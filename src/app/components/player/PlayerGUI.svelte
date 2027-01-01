<script>
    import { onDestroy } from "svelte";
    import PlayerDropdown from "./PlayerDropdown.svelte";
    import PlayerSettings from "./PlayerSettings.svelte";
    import WatchTogetherIcon from "../../icons/watchTogether.svg";
    import Icon from "../elements/Icon.svelte";
    import { ANIME_STICKERS } from "../../animeStickers.js";
    import {
        watchTogetherStore,
        toggleWatchTogetherChat,
    } from "../stores/watchTogetherStore.js";

    export let args;
    export let video;
    export let isFullscreen;
    export let isHidden;
    export let isPaused;
    export let currentTime;
    export let durationTime;
    export let durationSeconds = 0;
    export let progressPercent;
    export let loadedPercent;
    export let isScrubbing = false;
    export let playVideo;
    export let changeEpisode;
    export let startPlayback;
    export let cEpisode;
    export let dropdownShowed = false;
    export let transparentPercent = 50;
    export let changeQuality;
    export let changeUpscale;
    export let upscaleEnabled;
    export let changeAspectRatio;
    export let aspectRatio;
    export let changePlaybackRate;
    export let playbackRate = 1.0;
    export let onUserSeek = null;
    export let onTakeScreenshot = null;
    export let onSendReaction = null;
    export let skipTimes = null; // { op: { start, end } | null, ed: { start, end } | null }
    export let activeSkipPrompt = null; // "op" | "ed" | null
    export let skipToast = "";
    export let skipOpeningSeconds = 85;
    export let onSkipSegment = null;
    export let ambilightEnabled = true;
    export let ambilightIntensity = 65;
    export let onChangeAmbilight = null;
    export let visualSettings = null;
    export let onUpdateVisualSettings = null;
    export let onResetVisualSettings = null;
    export let compareSplit = 0;
    export let onChangeCompareSplit = null;
    export let upscaleStats = null;
    export let nextCountdown = null;
    export let onPlayNextNow = null;
    export let onCancelNextCountdown = null;
    export let switchToast = "";
    export let onToggleMobileHud = null;

    const isMobileRuntime = typeof window !== "undefined" && Boolean(window.__ANIXARTMET_MOBILE__);

    let clickPauseTimer = null;
    let justFinishedScrubbing = false;

    function togglePlayPause() {
        if (!video) return;
        if (video.paused) startPlayback();
        else video.pause();
    }

    function isPlayerControlTarget(target) {
        return Boolean(
            target?.closest?.(
                "button, input, .gui-bottom-bar, .gui-top-bar, .gui-dropdown-left, .gui-settings-dropdown, .wt-react-popover, .skip-segment-btn, .next-ep-card",
            ),
        );
    }

    function handleDoubleClick(e) {
        clearTimeout(clickPauseTimer);
        clickPauseTimer = null;
        if (isPlayerControlTarget(e.target)) {
            return;
        }
        isFullscreen ? elecWindow.exitFullscreen() : elecWindow.enterFullscreen();
    }

    // Hover frame preview on timeline (Kodik / HLS / MP4)
    let previewCanvas = null;
    let previewVideo = null;
    let previewHls = null;
    let previewLoadedSrc = "";
    let previewFrameReady = false;
    let previewTimer = null;
    let previewHoverTime = "00:00";

    function destroyPreview() {
        clearTimeout(previewTimer);
        if (previewHls) {
            try { previewHls.destroy(); } catch {}
            previewHls = null;
        }
        if (previewVideo) {
            previewVideo.removeEventListener("seeked", drawPreviewFrame);
            previewVideo.removeAttribute("src");
            try { previewVideo.load(); } catch {}
            previewVideo = null;
        }
        previewLoadedSrc = "";
        previewFrameReady = false;
    }

    function drawPreviewFrame() {
        if (!previewVideo || !previewCanvas || previewVideo.readyState < 2) return;
        const ctx = previewCanvas.getContext("2d");
        if (!ctx) return;
        try {
            ctx.drawImage(previewVideo, 0, 0, previewCanvas.width, previewCanvas.height);
            previewFrameReady = true;
        } catch {
            previewFrameReady = false;
        }
    }

    async function ensurePreviewSource(src) {
        if (!src || src === previewLoadedSrc) return;
        destroyPreview();
        previewLoadedSrc = src;

        const v = document.createElement("video");
        v.muted = true;
        v.preload = "auto";
        v.crossOrigin = "anonymous";
        v.playsInline = true;
        v.addEventListener("seeked", drawPreviewFrame);
        previewVideo = v;

        const isHls = /\.m3u8(\?|$)/i.test(src) || /:hls:manifest\.m3u8/i.test(src);
        if (isHls) {
            const HlsClass = typeof window !== "undefined" ? window.Hls : null;
            if (HlsClass?.isSupported?.()) {
                try {
                    const inst = new HlsClass({
                        maxBufferLength: 4,
                        maxMaxBufferLength: 6,
                        maxBufferSize: 8 * 1024 * 1024,
                        startLevel: 0,
                        enableWorker: true,
                    });
                    previewHls = inst;
                    inst.loadSource(src);
                    inst.attachMedia(v);
                } catch {
                    previewFrameReady = false;
                }
            } else {
                v.src = src;
            }
        } else {
            v.src = src;
        }
    }

    function schedulePreviewSeek(percent) {
        if (!video?.duration || !args?.src) return;
        const target = Math.max(0, Math.min(video.duration, (video.duration / 100) * percent));
        previewHoverTime = utils.returnFormatedTime(target);
        ensurePreviewSource(args.src);
        clearTimeout(previewTimer);
        previewTimer = setTimeout(() => {
            if (!previewVideo || previewVideo.readyState < 1) return;
            try {
                if (Math.abs(previewVideo.currentTime - target) > 0.6) {
                    previewVideo.currentTime = target;
                } else {
                    drawPreviewFrame();
                }
            } catch {}
        }, 140);
    }

    $: if (args?.src && previewLoadedSrc && args.src !== previewLoadedSrc) {
        destroyPreview();
    }

    $: effectiveDuration = durationSeconds > 0 ? durationSeconds : (video?.duration > 0 ? video.duration : 0);
    $: opSegStyle = skipTimes?.op && effectiveDuration > 0
        ? `left:${Math.max(0, (skipTimes.op.start / effectiveDuration) * 100)}%;width:${Math.min(100, ((skipTimes.op.end - skipTimes.op.start) / effectiveDuration) * 100)}%;`
        : "";
    $: edSegStyle = skipTimes?.ed && effectiveDuration > 0
        ? `left:${Math.max(0, (skipTimes.ed.start / effectiveDuration) * 100)}%;width:${Math.min(100, ((skipTimes.ed.end - skipTimes.ed.start) / effectiveDuration) * 100)}%;`
        : "";

    let showReactions = false;
    let reactionTab = "stickers"; // "stickers" | "emoji"
    const reactionEmojis = [
        "🔥", "😂", "🤣", "😭", "😮", "😍",
        "❤️", "💔", "🥺", "😳", "🥰", "😤",
        "👏", "👍", "👎", "💀", "🤡", "🫡",
        "🤯", "😱", "😎", "🍿", "✨", "💯",
    ];

    $: wt = $watchTogetherStore;

    let pipSupported =
        typeof document !== "undefined" && Boolean(document.pictureInPictureEnabled);
    let isPip = false;
    let boundPipVideo = null;

    function handleEnterPip() {
        isPip = true;
    }

    function handleLeavePip() {
        isPip = false;
    }

    $: if (video !== boundPipVideo) {
        if (boundPipVideo) {
            boundPipVideo.removeEventListener("enterpictureinpicture", handleEnterPip);
            boundPipVideo.removeEventListener("leavepictureinpicture", handleLeavePip);
        }
        boundPipVideo = video;
        if (boundPipVideo) {
            boundPipVideo.addEventListener("enterpictureinpicture", handleEnterPip);
            boundPipVideo.addEventListener("leavepictureinpicture", handleLeavePip);
        }
        isPip = Boolean(video && document.pictureInPictureElement === video);
    }

    async function togglePictureInPicture(e) {
        e.stopPropagation();
        if (!video || !pipSupported) return;
        try {
            if (document.pictureInPictureElement) {
                await document.exitPictureInPicture();
            } else if (video.readyState >= video.HAVE_METADATA) {
                await video.requestPictureInPicture();
            }
        } catch (error) {
            console.warn("PiP toggle failed", error?.name ?? error);
        }
    }

    let showTimelineMouse = false;
    let showSettings = false;
    let mousePosPercent = 0;
    let dropdownElements, dropdownType;
    let dropdownRootType = null;
    let dropdownHistory = [];
    let dropdownRequest = 0;
    let dropdownError = null;
    let relatedMaxPage = 0;
    export let volumePercent = 50;

    function onClickGui(e) {
        if (isPlayerControlTarget(e.target)) return;

        const hadOverlay = showSettings || dropdownShowed || showReactions;
        dropdownRequest++;
        dropdownError = null;
        if (showSettings) {
            showSettings = false;
        }

        if (dropdownShowed) {
            dropdownShowed = false;
            dropdownRootType = null;
        }
        if (showReactions) {
            showReactions = false;
        }

        if (hadOverlay || isScrubbing || justFinishedScrubbing) return;

        if (isMobileRuntime) {
            onToggleMobileHud?.();
            return;
        }

        clearTimeout(clickPauseTimer);
        clickPauseTimer = setTimeout(() => {
            clickPauseTimer = null;
            togglePlayPause();
        }, 180);
    }

    function onElementClick(e) {
        const request = ++dropdownRequest;
        dropdownError = null;
        selectDropdownItem(e.detail, request).catch(() => {
            if (request === dropdownRequest) dropdownError = "Не удалось загрузить список";
        });
    }

    async function selectDropdownItem(argsElement, request) {
        const relatedRelease = argsElement.history.find(x => x.type === "related")?.selectedValue;
        const releaseId = relatedRelease?.id ?? args.release.id;
        const nextPage = (elements, type) => {
            if (request === dropdownRequest) argsElement.nextPage(argsElement.value, elements, type);
        };

        switch (argsElement.type) {
            case "episodes":
                playVideo(argsElement.value, relatedRelease ? {
                    ...relatedRelease,
                    related: args.release.related,
                    related_count: args.release.related_count,
                } : args.release, argsElement.elements.map(x => x.value));
                argsElement.close();
                break;

            case "dubbers":
                const s = await anixApi.episode.sources(
                    releaseId,
                    argsElement.value.id,
                );
                if (request !== dropdownRequest) return;

                let elements = [];
                let type = "sources";

                if (s.sources.length == 1) {
                    const ep = await anixApi.episode.episodes(
                        releaseId,
                        argsElement.value.id,
                        s.sources[0].id,
                    );
                    if (request !== dropdownRequest) return;

                    const epList = ep.episodes.map((x) =>
                        x.source?.name ? x : { ...x, source: { ...s.sources[0], type: s.sources[0].type || argsElement.value } },
                    );

                    // Seamless switch on the exact same episode & timestamp when switching dubber for current release
                    const matched = !relatedRelease && cEpisode
                        ? epList.find((x) => x.position === cEpisode.position)
                        : null;
                    if (matched && video && Number.isFinite(video.currentTime)) {
                        playVideo(matched, args.release, epList, {
                            preserveTime: video.currentTime,
                            autoPlay: !video.paused,
                            switchLabel: `${argsElement.value.name} · ${s.sources[0].name}`,
                        });
                        argsElement.close();
                        return;
                    }

                    type = "episodes";
                    elements = epList.map((x) => ({
                        title: x.name,
                        subtitle: `${argsElement.value.name} | ${s.sources[0].name}`,
                        value: x,
                    }));
                } else {
                    const currentSourceId = cEpisode?.source?.id ?? args.episodeSource?.id;
                    const currentDubberId = cEpisode?.source?.type?.id ?? args.episodeSource?.type?.id;
                    elements = s.sources.map((x) => ({
                        title: `${x.name}${!relatedRelease && argsElement.value.id === currentDubberId && x.id === currentSourceId ? "  ✓" : ""}`,
                        subtitle: `${x.episodes_count} эпизодов · переключит с текущей секунды`,
                        image: {
                            type: "default",
                            src: x.icon ?? "./assets/icons/defaultDubber.svg",
                        },
                        value: { ...x, type: x.type || argsElement.value },
                    }));
                }

                nextPage(elements, type);
                break;

            case "sources":
                const dubber = argsElement.history.find(
                    (x) => x.type == "dubbers",
                ).selectedValue;

                const ep = await anixApi.episode.episodes(
                    releaseId,
                    dubber.id,
                    argsElement.value.id,
                );
                if (request !== dropdownRequest) return;
                const epList = ep.episodes.map((x) =>
                    x.source?.name ? x : { ...x, source: { ...argsElement.value, type: argsElement.value.type || dubber } },
                );

                // Seamless switch on the exact same episode & timestamp
                const matchedEp = !relatedRelease && cEpisode
                    ? epList.find((x) => x.position === cEpisode.position)
                    : null;
                if (matchedEp && video && Number.isFinite(video.currentTime)) {
                    playVideo(matchedEp, args.release, epList, {
                        preserveTime: video.currentTime,
                        autoPlay: !video.paused,
                        switchLabel: `${dubber.name} · ${argsElement.value.name}`,
                    });
                    argsElement.close();
                    return;
                }

                nextPage(
                    epList.map((x) => ({
                        title: x.name,
                        subtitle: `${dubber.name} | ${argsElement.value.name}`,
                        value: x,
                    })),
                    "episodes",
                );
                break;

            case "related":
                const dubbers = await anixApi.episode.types(
                    argsElement.value.id,
                );
                nextPage(
                    dubbers.types.map((z) => ({
                        title: z.name,
                        subtitle: `${z.episodes_count} Эпизодов`,
                        image: {
                            type: "default",
                            src: z.icon ?? "./assets/icons/defaultDubber.svg",
                        },
                        value: z,
                    })),
                    "dubbers",
                );
                break;
        }
    }

    function showEpisodesDropdown(e) {
        e.stopPropagation();
        if (dropdownShowed && dropdownRootType === "episodes") {
            dropdownRequest++;
            dropdownShowed = false;
            dropdownRootType = null;
            dropdownError = null;
            return;
        }
        showSettings = false;
        showReactions = false;
        dropdownRequest++;
        dropdownHistory = [];
        dropdownError = null;
        dropdownElements = args.episodes.map((x) => ({
            title: x.name,
            subtitle: x.source?.name,
            value: x,
        }));
        dropdownType = "episodes";
        dropdownRootType = "episodes";
        dropdownShowed = true;
    }

    async function showDubbersDropdown(e) {
        e.stopPropagation();
        if (dropdownShowed && dropdownRootType === "dubbers") {
            dropdownRequest++;
            dropdownShowed = false;
            dropdownRootType = null;
            dropdownError = null;
            return;
        }
        showSettings = false;
        showReactions = false;
        const request = ++dropdownRequest;
        dropdownError = null;
        try {
            const dubbers = await anixApi.episode.types(args.release.id);
            if (request !== dropdownRequest) return;
            const activeDubberId = cEpisode?.source?.type?.id ?? args.episodeSource?.type?.id;
            dropdownHistory = [];
            dropdownElements = dubbers.types.map((z) => ({
                title: `${z.name}${z.id === activeDubberId ? "  ✓" : ""}`,
                subtitle: `${z.episodes_count} эпизодов · без потери таймкода`,
                image: {
                    type: "default",
                    src: z.icon ?? "./assets/icons/defaultDubber.svg",
                },
                value: z,
            }));
            dropdownType = "dubbers";
            dropdownRootType = "dubbers";
            dropdownShowed = true;
        } catch {
            if (request === dropdownRequest) dropdownError = "Не удалось загрузить озвучки";
        }
    }

    async function showRelatedReleasesDropdown(e) {
        e.stopPropagation();
        if (dropdownShowed && dropdownRootType === "related") {
            dropdownRequest++;
            dropdownShowed = false;
            dropdownRootType = null;
            dropdownError = null;
            return;
        }
        showSettings = false;
        showReactions = false;
        const request = ++dropdownRequest;
        dropdownError = null;
        try {
            const related = await anixApi.related.get(
                args.release.related.id,
                0,
            );
            if (request !== dropdownRequest) return;
            dropdownHistory = [];
            relatedMaxPage = related.total_page_count;
            dropdownElements = related.content.map((b) => ({
                title: b.title_ru,
                subtitle: b.title_original,
                description: b.description,
                image: {
                    type: "poster",
                    src: b.image,
                },
                value: b,
            }));
            dropdownType = "related";
            dropdownRootType = "related";
            dropdownShowed = true;
        } catch {
            if (request === dropdownRequest) dropdownError = "Не удалось загрузить связанные релизы";
        }
    }

    onDestroy(() => {
        clearTimeout(clickPauseTimer);
        dropdownRequest++;
        destroyPreview();
        if (boundPipVideo) {
            boundPipVideo.removeEventListener("enterpictureinpicture", handleEnterPip);
            boundPipVideo.removeEventListener("leavepictureinpicture", handleLeavePip);
        }
        if (document.pictureInPictureElement && document.pictureInPictureElement === boundPipVideo) {
            document.exitPictureInPicture().catch(() => {});
        }
    });

    function playerMouseMove(e) {
        if (isScrubbing) {
            const timelineContainer = document.querySelector(".gui-timeline");
            const rect = timelineContainer.getBoundingClientRect();

            const percent =
                (Math.min(Math.max(0, e.x - rect.x), rect.width) / rect.width) *
                100;

            video.currentTime = (video.duration / 100) * percent;
            currentTime = utils.returnFormatedTime(video.currentTime);
            progressPercent = percent;
        }
    }

    function playerMouseUp(e) {
        if (isScrubbing) {
            isScrubbing = false;
            justFinishedScrubbing = true;
            setTimeout(() => {
                justFinishedScrubbing = false;
            }, 0);
            onUserSeek?.(video?.currentTime ?? 0, "seek", false);
            startPlayback();
        }
    }

    function timelineMouseMove(e) {
        const timelineContainer = document.querySelector(".gui-timeline");
        const rect = timelineContainer.getBoundingClientRect();

        const percent =
            (Math.min(Math.max(0, e.x - rect.x), rect.width) / rect.width) *
            100;
        mousePosPercent = percent;
        schedulePreviewSeek(percent);

        if (isScrubbing) {
            video.currentTime = (video.duration / 100) * percent;
            currentTime = utils.returnFormatedTime(video.currentTime);
            progressPercent = percent;
        }
    }

    function timelineMouseDown(e) {
        if (!isScrubbing) {
            isScrubbing = true;
            video.pause();

            const timelineContainer = document.querySelector(".gui-timeline");
            const rect = timelineContainer.getBoundingClientRect();

            const percent =
                (Math.min(Math.max(0, e.x - rect.x), rect.width) / rect.width) *
                100;

            video.currentTime = (video.duration / 100) * percent;
            currentTime = utils.returnFormatedTime(video.currentTime);
            progressPercent = percent;
        }
    }

    function timelineMouseUp(e) {
        if (!isScrubbing) return;
        isScrubbing = false;
        justFinishedScrubbing = true;
        setTimeout(() => {
            justFinishedScrubbing = false;
        }, 0);
        onUserSeek?.(video?.currentTime ?? 0, "seek", false);
        startPlayback();
    }
    function timelineTouchStart(e) {
        const touch = e.touches?.[0];
        if (!touch || !video?.duration) return;
        isScrubbing = true;
        video.pause();
        const rect = e.currentTarget.getBoundingClientRect();
        const percent = (Math.min(Math.max(0, touch.clientX - rect.left), rect.width) / rect.width) * 100;
        video.currentTime = (video.duration / 100) * percent;
        currentTime = utils.returnFormatedTime(video.currentTime);
        progressPercent = percent;
    }

    function timelineTouchMove(e) {
        if (!isScrubbing || !video?.duration) return;
        const touch = e.touches?.[0];
        if (!touch) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const percent = (Math.min(Math.max(0, touch.clientX - rect.left), rect.width) / rect.width) * 100;
        video.currentTime = (video.duration / 100) * percent;
        currentTime = utils.returnFormatedTime(video.currentTime);
        progressPercent = percent;
    }

    function timelineTouchEnd() {
        if (!isScrubbing) return;
        isScrubbing = false;
        justFinishedScrubbing = true;
        setTimeout(() => {
            justFinishedScrubbing = false;
        }, 50);
        onUserSeek?.(video?.currentTime ?? 0, "seek", false);
        startPlayback();
    }
</script>

<div
    class="player-gui"
    class:hide-gui={isHidden && !isPaused}
    style="--back-transparent: {transparentPercent / 100}"
    onmousemove={playerMouseMove}
    onmouseup={playerMouseUp}
    onclick={onClickGui}
    ondblclick={handleDoubleClick}
>
    {#if skipToast}
        <div class="skip-toast">{skipToast}</div>
    {/if}

    {#if switchToast}
        <div class="switch-toast">{switchToast}</div>
    {/if}

    {#if nextCountdown?.episode}
        <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
        <div class="next-ep-card flex-row" onclick={(e) => e.stopPropagation()}>
            {#if nextCountdown.previewImage}
                <img src={nextCountdown.previewImage} alt="" class="next-ep-thumb" />
            {/if}
            <div class="next-ep-info flex-column">
                <span class="next-ep-kicker">Следующая серия через {nextCountdown.secondsLeft} с</span>
                <span class="next-ep-title">{nextCountdown.episode.name}</span>
                <div class="next-ep-bar">
                    <div
                        class="next-ep-bar-fill"
                        style="width: {Math.max(0, Math.min(100, ((nextCountdown.total - nextCountdown.secondsLeft) / Math.max(1, nextCountdown.total)) * 100))}%"
                    ></div>
                </div>
                <div class="next-ep-actions flex-row">
                    <button type="button" class="next-ep-btn primary" onclick={() => onPlayNextNow?.()}>
                        ▶ Сейчас
                    </button>
                    <button type="button" class="next-ep-btn" onclick={() => onCancelNextCountdown?.()}>
                        Отмена
                    </button>
                </div>
            </div>
        </div>
    {/if}

    {#if activeSkipPrompt && skipTimes?.[activeSkipPrompt]}
        <button
            type="button"
            class="skip-segment-btn"
            onclick={(e) => {
                e.stopPropagation();
                onSkipSegment?.(activeSkipPrompt);
            }}
        >
            {activeSkipPrompt === "op" ? "Пропустить опенинг" : "Пропустить эндинг"} ↷
        </button>
    {/if}
    <div class="gui-top-bar flex-row">
        {#if isMobileRuntime}
            <button
                type="button"
                class="gui-mobile-back"
                aria-label="Назад"
                onclick={(e) => {
                    e.stopPropagation();
                    window.__anixMobileBack?.();
                }}
            >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M15 18l-6-6 6-6" />
                </svg>
            </button>
        {/if}
        <div class="gui-title flex-column">
            <span class="gui-release-title">{args.release.title_ru}</span>
            <span class="gui-release-episode">
                {#if cEpisode}
                    {cEpisode.source?.type?.name ?? args.episodes[0]?.source?.type?.name ?? ""} | {cEpisode.name}
                {/if}
            </span>
        </div>
    </div>
    <div class="gui-middle-bar">
        <button
            class="gui-play-button"
            aria-label={isPaused ? "Воспроизвести" : "Пауза"}
            onclick={(e) => {
                e.stopPropagation();
                clearTimeout(clickPauseTimer);
                clickPauseTimer = null;
                togglePlayPause();
                e.currentTarget.blur();
            }}
        >
            {#if isPaused}
                <svg
                    class="gui-play-icon"
                    viewBox="0 0 24 24"
                    width="30"
                    height="30"
                    fill="currentColor"
                    aria-hidden="true"
                >
                    <path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l10.97-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14z" />
                </svg>
            {:else}
                <svg
                    class="gui-pause-icon"
                    viewBox="0 0 24 24"
                    width="28"
                    height="28"
                    fill="currentColor"
                    aria-hidden="true"
                >
                    <rect x="6.5" y="5" width="4" height="14" rx="1.4" />
                    <rect x="13.5" y="5" width="4" height="14" rx="1.4" />
                </svg>
            {/if}
        </button>
    </div>
    <div class="gui-dropdown-left flew-column">
        {#if dropdownError}
            <p role="status">{dropdownError}</p>
        {/if}
        <PlayerDropdown
            elements={dropdownElements}
            bind:historyElements={dropdownHistory}
            bind:isShow={dropdownShowed}
            bind:type={dropdownType}
            on:elementClick={onElementClick}
        />
    </div>
    <div class="gui-settings-dropdown flew-column">
        <PlayerSettings
            bind:isShow={showSettings}
            currentSettings={{
                currentQuality: args.currentQuality,
                avaliableQuality: args.avaliableQuality,
                upscaleEnabled,
                aspectRatio,
            }}
            {changeQuality}
            {changeUpscale}
            {changeAspectRatio}
            {changePlaybackRate}
            {playbackRate}
            {video}
            {ambilightEnabled}
            {ambilightIntensity}
            {onChangeAmbilight}
            {visualSettings}
            {onUpdateVisualSettings}
            {onResetVisualSettings}
            {compareSplit}
            {onChangeCompareSplit}
            {upscaleStats}
        />
    </div>
    <div class="gui-bottom-bar flex-column">
        <div class="top-content container flex-row">
            <div class="left-content">
                <div class="time-container">
                    <div class="time-info flex-row">
                        <span id="current-time">{currentTime ?? "00:00"}</span>
                        <span class="delimiter">/</span>
                        <span id="duration-time">{durationTime ?? "00:00"}</span
                        >
                    </div>
                </div>
            </div>
            <div class="right-content flex-row">
                <div class="gui-volume-control">
                    <input
                        type="range"
                        id="volume-position"
                        min="0"
                        max="1"
                        step="0.01"
                        class="volume-input"
                        style="--volume-position: {volumePercent}%"
                        oninput={function () {
                            volumePercent =
                                ((this.value - this.min) /
                                    (this.max - this.min)) *
                                100;
                        }}
                    />
                </div>
                {#if wt.active}
                    <div class="wt-react-wrap">
                        {#if showReactions}
                            <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
                            <div
                                class="wt-react-popover"
                                onclick={(e) => e.stopPropagation()}
                                onwheel={(e) => e.stopPropagation()}
                            >
                                <div class="wt-react-tabs">
                                    <button
                                        type="button"
                                        class="wt-react-tab"
                                        class:wt-react-tab-active={reactionTab === "stickers"}
                                        onclick={() => (reactionTab = "stickers")}
                                    >
                                        Аниме
                                    </button>
                                    <button
                                        type="button"
                                        class="wt-react-tab"
                                        class:wt-react-tab-active={reactionTab === "emoji"}
                                        onclick={() => (reactionTab = "emoji")}
                                    >
                                        Эмодзи
                                    </button>
                                </div>
                                {#if reactionTab === "stickers"}
                                    <div class="wt-sticker-grid">
                                        {#each ANIME_STICKERS as st (st.id)}
                                            <button
                                                type="button"
                                                class="wt-sticker-btn"
                                                title={st.label}
                                                onclick={() => {
                                                    onSendReaction?.(st.token);
                                                    showReactions = false;
                                                }}
                                            >
                                                <img
                                                    src={st.src}
                                                    alt={st.label}
                                                    class="wt-sticker-img wt-st-anim-{st.anim}"
                                                    draggable="false"
                                                />
                                            </button>
                                        {/each}
                                    </div>
                                {:else}
                                    <div class="wt-emoji-grid">
                                        {#each reactionEmojis as emoji}
                                            <button
                                                type="button"
                                                class="wt-react-emoji"
                                                onclick={() => {
                                                    onSendReaction?.(emoji);
                                                    showReactions = false;
                                                }}
                                            >
                                                {emoji}
                                            </button>
                                        {/each}
                                    </div>
                                {/if}
                            </div>
                        {/if}
                        <button
                            class="gui-bottom-button"
                            class:pip-active={showReactions}
                            title="Отправить реакцию"
                            aria-label="Реакции"
                            onclick={(e) => {
                                e.stopPropagation();
                                showReactions = !showReactions;
                            }}
                        >
                            <span style="font-size: 20px; line-height: 1;">😊</span>
                        </button>
                    </div>
                    <button
                        class="gui-bottom-button wt-chat-toggle"
                        class:pip-active={wt.chatOpen}
                        title="Чат комнаты ({wt.participants.length})"
                        aria-label="Чат комнаты"
                        onclick={(e) => {
                            e.stopPropagation();
                            toggleWatchTogetherChat();
                        }}
                    >
                        <Icon src={WatchTogetherIcon} varColor="--main-text-color" size={{ width: 22, height: 22 }} />
                        {#if wt.unreadCount > 0}
                            <span class="wt-unread-badge">{wt.unreadCount > 99 ? "99+" : wt.unreadCount}</span>
                        {/if}
                    </button>
                {/if}
                <button
                    class="gui-bottom-button"
                    title="Скриншот кадра (F12)"
                    aria-label="Скриншот кадра"
                    onclick={(e) => {
                        e.stopPropagation();
                        onTakeScreenshot?.();
                    }}
                >
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
                        <circle cx="12" cy="13" r="4"></circle>
                    </svg>
                </button>
                <button
                    class="gui-bottom-button"
                    onclick={(e) => {
                        e.stopPropagation();
                        showSettings = !showSettings;
                    }}
                >
                    <img
                        src="./assets/icons/settingsFilled.svg"
                        alt="settings"
                        width="28px"
                        height="28px"
                    />
                </button>
                <button
                    class="gui-bottom-button"
                    class:bottom-disabled={!pipSupported}
                    class:pip-active={isPip}
                    title={isPip ? "Выйти из режима «Картинка в картинке»" : "Картинка в картинке"}
                    aria-label="Картинка в картинке"
                    disabled={!pipSupported}
                    onclick={togglePictureInPicture}
                >
                    <img
                        src="./assets/icons/pipButton.svg"
                        alt="PiP"
                        width="30px"
                        height="28px"
                    />
                </button>
                <button
                    class="gui-bottom-button"
                    onclick={() => {
                        isFullscreen
                            ? elecWindow.exitFullscreen()
                            : elecWindow.enterFullscreen();
                    }}
                >
                    <img
                        src="./assets/icons/{isFullscreen
                            ? 'exitFullscreen.svg'
                            : 'joinFullscreen.svg'}"
                        alt="fullscreen"
                        width="20px"
                        height="20px"
                    />
                </button>
            </div>
        </div>
        <div class="middle-content container flex-row">
            <div
                class="gui-timeline"
                onmouseenter={() => {
                    showTimelineMouse = true;
                }}
                onmouseleave={() => {
                    showTimelineMouse = false;
                }}
                onmousemove={timelineMouseMove}
                onmousedown={timelineMouseDown}
                onmouseup={timelineMouseUp}
                ontouchstart={timelineTouchStart}
                ontouchmove={timelineTouchMove}
                ontouchend={timelineTouchEnd}
                ontouchcancel={timelineTouchEnd}
            >
                <div
                    class="timeline"
                    style="--progress-position: {progressPercent}%; --loaded-position: {loadedPercent}%"
                >
                    {#if opSegStyle}
                        <div class="timeline-seg timeline-seg-op" style={opSegStyle}></div>
                    {/if}
                    {#if edSegStyle}
                        <div class="timeline-seg timeline-seg-ed" style={edSegStyle}></div>
                    {/if}
                    <div
                        class="timeline-dot"
                        style={isScrubbing ? "--scale: 1.6" : ""}
                    ></div>
                    <div
                        class="timeline-mouse"
                        style="--mouse-position: {mousePosPercent}%"
                        class:hide={!showTimelineMouse || isScrubbing}
                    ></div>
                    {#if showTimelineMouse && video?.duration > 0}
                        <div
                            class="timeline-preview flex-column"
                            style="left: {Math.max(7, Math.min(93, mousePosPercent))}%;"
                        >
                            <canvas
                                bind:this={previewCanvas}
                                width="160"
                                height="90"
                                class="timeline-preview-canvas"
                                class:hide={!previewFrameReady}
                            ></canvas>
                            <span class="timeline-preview-time">{previewHoverTime}</span>
                        </div>
                    {/if}
                </div>
            </div>
        </div>
        <div class="bottom-content container flex-row">
            <div class="left-content flex-row">
                <button
                    class="player-bottom-button"
                    onclick={showEpisodesDropdown}
                >
                    <img src="./assets/icons/episodeIcon.svg" alt="episode" />
                    <span>Серии</span>
                </button>
                <button
                    class="player-bottom-button"
                    class:bottom-disabled={Boolean(args.release?.isLibriaDirect)}
                    onclick={(e) => {
                        if (!args.release?.isLibriaDirect) showDubbersDropdown(e);
                    }}
                >
                    <img
                        src="./assets/icons/dubbersIcon.svg"
                        width="22px"
                        alt="dubbers"
                    />
                    <span>Озвучка</span>
                </button>
                <button
                    class="player-bottom-button"
                    class:bottom-disabled={args.release.related_count == 0 || Boolean(args.release?.isLibriaDirect)}
                    onclick={(e) => {
                        if (args.release.related_count > 0 && !args.release?.isLibriaDirect)
                            showRelatedReleasesDropdown(e);
                    }}
                >
                    <img src="./assets/icons/linkedRelease.svg" alt="linked" />
                    <span>Связанные релизы</span>
                </button>
            </div>
            <div class="right-content flex-row">
                <button
                    class="player-bottom-button"
                    onclick={() => {
                        if (skipTimes?.op && video.currentTime >= skipTimes.op.start - 5 && video.currentTime < skipTimes.op.end - 2) {
                            onSkipSegment?.("op");
                            return;
                        }
                        const step = Number(skipOpeningSeconds) || 85;
                        video.currentTime = Math.min(video.duration || Infinity, video.currentTime + step);
                        progressPercent = video.duration > 0 ? (video.currentTime / video.duration) * 100 : 0;
                        currentTime = utils.returnFormatedTime(video.currentTime);
                        onUserSeek?.(video.currentTime, "skip");
                    }}
                >
                    <img src="./assets/icons/skipOp.svg" alt="skipOp" />
                    <span>Пропуск опенинга</span>
                </button>
                <button
                    class="player-bottom-button"
                    class:bottom-disabled={!cEpisode || cEpisode.position === args.episodes.at(-1)?.position}
                    onclick={() => changeEpisode(1)}
                >
                    <img src="./assets/icons/next.svg" alt="next" />
                    <span>{cEpisode ? args.episodes[args.episodes.findIndex(
                        (x) => x.position === cEpisode.position,
                    ) + 1]?.name ?? "Серия отсутствует" : "Серия отсутствует"}</span>
                </button>
            </div>
        </div>
    </div>
</div>

<style>
    .player-gui {
        width: 100%;
        height: 100%;
        position: absolute;
        z-index: 2;
        background: transparent;
        transition: opacity 0.35s ease;
        opacity: 1;
    }

    .gui-top-bar {
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        padding: 20px 30px 44px;
        gap: 12px;
        align-items: flex-start;
        background: linear-gradient(180deg, rgba(6, 6, 11, 0.84) 0%, rgba(6, 6, 11, 0.42) 55%, transparent 100%);
        pointer-events: none;
        z-index: 2;
    }

    .gui-mobile-back {
        pointer-events: auto;
        width: 38px;
        height: 38px;
        border-radius: 50%;
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        background: rgba(18, 17, 26, 0.82);
        border: 1px solid rgba(255, 255, 255, 0.16);
        color: #ffffff;
    }

    .gui-dropdown-left {
        position: absolute;
        bottom: 152px;
        left: 16px;
        z-index: 20;
    }

    .gui-settings-dropdown {
        position: absolute;
        bottom: 152px;
        right: 16px;
        z-index: 20;
    }

    .bottom-disabled {
        opacity: 0.48;
    }

    .bottom-disabled:hover,
    .bottom-disabled:active {
        background: rgba(20, 19, 28, 0.72) !important;
        border-color: rgba(255, 255, 255, 0.08) !important;
        transform: none !important;
        cursor: default;
    }

    .player-bottom-button {
        height: 40px;
        display: flex;
        justify-content: center;
        align-items: center;
        margin: 8px 4px 12px;
        padding: 0 16px;
        border-radius: 999px;
        background: rgba(20, 19, 28, 0.8);
        backdrop-filter: blur(5px);
        border: 1px solid rgba(255, 255, 255, 0.1);
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.28);
        transition: background 0.16s ease, border-color 0.16s ease, transform 0.14s ease;
        color: #f4f2f8;
    }

    .player-bottom-button:hover {
        background: rgba(var(--accent-rgb), 0.22);
        border-color: rgba(var(--accent-rgb), 0.45);
        transform: translateY(-1px);
    }

    .player-bottom-button:active {
        background: rgba(var(--accent-rgb), 0.34);
        transform: translateY(0);
    }

    .player-bottom-button img {
        margin-right: 7px;
        opacity: 0.92;
    }

    .player-bottom-button:first-child {
        margin-left: 8px;
    }

    .player-bottom-button:last-child {
        margin-right: 8px;
    }

    .player-bottom-button span {
        font-size: 13px;
        font-weight: 600;
        white-space: pre;
    }

    .timeline {
        width: 100%;
        height: 6px;
        background-color: rgba(255, 255, 255, 0.18);
        border-radius: 99px;
        position: relative;
        cursor: pointer;
        transition: height 0.15s ease;
    }

    .gui-timeline:hover .timeline {
        height: 8px;
    }

    .timeline .timeline-mouse {
        position: absolute;
        left: 0;
        top: 0;
        bottom: 0;
        background-color: rgba(255, 255, 255, 0.32);
        width: var(--mouse-position, 0);
        border-radius: 99px;
        pointer-events: none;
    }

    .timeline .timeline-dot {
        --scale: 1.05;
        position: absolute;
        left: var(--progress-position, 0);
        transform: translate(-50%, -50%) scale(var(--scale));
        transition: transform 150ms ease-in-out, box-shadow 150ms ease;
        width: 14px;
        height: 14px;
        border-radius: 50%;
        top: 50%;
        background: #ffffff;
        border: 2px solid var(--accent-color);
        box-shadow: 0 0 12px rgba(var(--accent-rgb), 0.78);
        z-index: 3;
    }

    .gui-timeline:hover .timeline .timeline-dot {
        --scale: 1.25;
    }

    .timeline::before {
        content: "";
        width: var(--loaded-position, 0);
        background-color: rgba(255, 255, 255, 0.34);
        top: 0;
        bottom: 0;
        border-radius: 99px;
        position: absolute;
        left: 0;
        transition: width 0.15s ease;
    }

    .timeline::after {
        content: "";
        width: var(--progress-position, 0);
        background: linear-gradient(90deg, var(--accent-color), var(--accent-soft-hex));
        top: 0;
        bottom: 0;
        border-radius: 99px;
        position: absolute;
        left: 0;
        box-shadow: 0 0 10px rgba(var(--accent-rgb), 0.5);
        z-index: 1;
    }

    .left-content {
        margin-left: 16px;
    }

    .time-info {
        align-items: center;
        justify-content: center;
        background: rgba(20, 19, 28, 0.82);
        backdrop-filter: blur(5px);
        border: 1px solid rgba(255, 255, 255, 0.1);
        color: #f4f2f8;
        border-radius: 999px;
        padding: 0 14px;
        font-size: 12.5px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        width: max-content;
        height: 32px;
        margin-bottom: 6px;
        min-width: 86px;
        gap: 4px;
    }

    .delimiter {
        opacity: 0.5;
        margin: 0 2px;
    }

    .player-gui .gui-top-bar,
    .player-gui .gui-middle-bar,
    .player-gui .gui-bottom-bar,
    .player-gui .gui-dropdown-left,
    .player-gui .gui-settings-dropdown {
        transition: opacity 0.26s ease;
    }

    .player-gui.hide-gui {
        cursor: none;
    }

    .player-gui.hide-gui .gui-top-bar,
    .player-gui.hide-gui .gui-middle-bar,
    .player-gui.hide-gui .gui-bottom-bar,
    .player-gui.hide-gui .gui-dropdown-left,
    .player-gui.hide-gui .gui-settings-dropdown,
    .player-gui.hide-gui .gui-play-button {
        opacity: 0;
        pointer-events: none;
    }

    .gui-bottom-bar {
        position: absolute;
        bottom: 0;
        left: 0;
        right: 0;
        padding: 36px 8px 6px;
        background: linear-gradient(0deg, rgba(6, 6, 11, 0.92) 0%, rgba(6, 6, 11, 0.55) 55%, transparent 100%);
        display: flex;
        z-index: 3;
        justify-content: space-between;
        color: #f4f2f8;
        font-size: 12px;
        align-items: center;
    }

    .gui-middle-bar {
        position: absolute;
        top: 50%;
        transform: translateY(-50%);
        left: 0;
        right: 0;
        z-index: 3;
        display: flex;
        width: 100%;
        justify-content: center;
        align-items: center;
        pointer-events: none;
    }

    .time-container {
        height: 100%;
        display: flex;
        align-items: end;
    }

    .gui-timeline {
        width: 100%;
        margin: 4px 16px 6px;
        display: flex;
        justify-content: center;
        align-items: center;
        position: relative;
        height: 20px;
        cursor: pointer;
    }

    .gui-play-button {
        pointer-events: auto;
        display: flex;
        padding: 0;
        line-height: 0;
        border-radius: 50%;
        width: 74px;
        height: 74px;
        justify-content: center;
        align-items: center;
        background: rgba(18, 17, 26, 0.82);
        backdrop-filter: blur(6px);
        border: 1.5px solid rgba(255, 255, 255, 0.18);
        box-shadow: 0 10px 32px rgba(0, 0, 0, 0.45);
        transition: background 0.18s ease, border-color 0.18s ease, transform 0.16s ease, box-shadow 0.2s ease;
        color: #ffffff;
        cursor: pointer;
    }

    .gui-play-icon,
    .gui-pause-icon {
        display: block;
        flex-shrink: 0;
    }

    .gui-play-icon {
        transform: translateX(1px);
    }

    .gui-play-button:hover {
        background: linear-gradient(135deg, rgba(var(--accent-rgb), 0.88), rgba(var(--accent-deep-rgb), 0.88));
        border-color: rgba(255, 160, 188, 0.65);
        transform: scale(1.07);
        box-shadow: 0 0 28px rgba(var(--accent-rgb), 0.52);
    }

    .gui-play-button:active {
        transform: scale(0.98);
    }

    .gui-volume-control {
        display: flex;
        margin-right: 10px;
        padding: 0 12px;
        height: 36px;
        border-radius: 999px;
        background: rgba(20, 19, 28, 0.8);
        backdrop-filter: blur(5px);
        border: 1px solid rgba(255, 255, 255, 0.08);
        justify-content: center;
        align-items: center;
    }

    .gui-title {
        margin-left: 0;
        margin-top: 0;
        gap: 6px;
        max-width: 78%;
    }

    .gui-release-title {
        font-size: 23px;
        color: #ffffff;
        font-weight: 700;
        letter-spacing: -0.01em;
        text-shadow: 0 2px 12px rgba(0, 0, 0, 0.65);
    }

    .gui-release-episode {
        width: fit-content;
        font-size: 12.5px;
        font-weight: 600;
        color: rgba(235, 232, 245, 0.88);
        padding: 3px 10px;
        border-radius: 999px;
        background: rgba(20, 19, 28, 0.76);
        backdrop-filter: blur(4px);
        border: 1px solid rgba(255, 255, 255, 0.1);
    }

    .gui-fullscreen {
        display: flex;
        margin: 5px 5px 5px 10px;
        border-radius: 10px;
        width: 40px;
        height: 25px;
        justify-content: center;
        align-items: center;
        background-color: var(--alt-background-color);
    }

    .gui-bottom-button {
        width: 40px;
        height: 40px;
        border-radius: 50%;
        display: flex;
        margin: 3px;
        background: rgba(20, 19, 28, 0.76);
        backdrop-filter: blur(4px);
        border: 1px solid rgba(255, 255, 255, 0.08);
        transition: background 0.16s ease, border-color 0.16s ease, transform 0.14s ease;
        justify-content: center;
        align-items: center;
        color: #f4f2f8;
    }

    .gui-bottom-button:hover {
        background: rgba(var(--accent-rgb), 0.25);
        border-color: rgba(var(--accent-rgb), 0.45);
        transform: translateY(-1px);
    }

    .pip-active {
        background: rgba(var(--accent-rgb), 0.34);
        border-color: rgba(var(--accent-rgb), 0.55);
    }

    .wt-chat-toggle {
        position: relative;
    }

    .wt-react-wrap {
        position: relative;
        display: flex;
        align-items: center;
    }

    .wt-react-popover {
        position: absolute;
        bottom: 54px;
        right: -12px;
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 8px;
        border-radius: 16px;
        background: rgba(16, 16, 20, 0.96);
        border: 1px solid rgba(255, 255, 255, 0.14);
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
        z-index: 30;
        width: 226px;
        box-sizing: border-box;
    }

    .wt-react-tabs {
        display: flex;
        gap: 4px;
    }

    .wt-react-tab {
        flex: 1;
        height: 26px;
        border-radius: 8px;
        font-size: 11.5px;
        font-weight: 700;
        background: rgba(255, 255, 255, 0.08);
        color: rgba(255, 255, 255, 0.72);
    }

    .wt-react-tab-active {
        background: var(--slider-button-active-color, var(--accent-deep));
        color: #fff;
    }

    .wt-sticker-grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 5px;
        max-height: 196px;
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
        scrollbar-color: rgba(255, 255, 255, 0.28) transparent;
        padding-right: 2px;
    }

    .wt-emoji-grid {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 4px;
        max-height: 158px;
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
        scrollbar-color: rgba(255, 255, 255, 0.28) transparent;
        padding-right: 2px;
    }

    .wt-sticker-grid::-webkit-scrollbar,
    .wt-emoji-grid::-webkit-scrollbar {
        width: 5px;
    }

    .wt-sticker-grid::-webkit-scrollbar-track,
    .wt-emoji-grid::-webkit-scrollbar-track {
        background: transparent;
    }

    .wt-sticker-grid::-webkit-scrollbar-thumb,
    .wt-emoji-grid::-webkit-scrollbar-thumb {
        background: rgba(255, 255, 255, 0.28);
        border-radius: 99px;
    }

    .wt-sticker-btn {
        width: 100%;
        height: 62px;
        border-radius: 10px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: rgba(255, 255, 255, 0.04);
        transition: background-color 0.12s, transform 0.12s;
        padding: 3px;
        box-sizing: border-box;
    }

    .wt-sticker-btn:hover {
        background: rgba(255, 255, 255, 0.14);
        transform: scale(1.08);
    }

    .wt-sticker-img {
        width: 54px;
        height: 54px;
        object-fit: contain;
        filter: drop-shadow(0 2px 5px rgba(0, 0, 0, 0.4));
        pointer-events: none;
    }

    .wt-sticker-btn:hover .wt-st-anim-bounce { animation: stBounce 0.55s ease-in-out infinite; }
    .wt-sticker-btn:hover .wt-st-anim-shake { animation: stShake 0.35s ease-in-out infinite; }
    .wt-sticker-btn:hover .wt-st-anim-shiver { animation: stShiver 0.25s linear infinite; }
    .wt-sticker-btn:hover .wt-st-anim-pop { animation: stPop 0.5s ease-in-out infinite; }
    .wt-sticker-btn:hover .wt-st-anim-pulse { animation: stPulse 0.65s ease-in-out infinite; }
    .wt-sticker-btn:hover .wt-st-anim-wiggle { animation: stWiggle 0.5s ease-in-out infinite; }
    .wt-sticker-btn:hover .wt-st-anim-sway { animation: stSway 0.8s ease-in-out infinite; }
    .wt-sticker-btn:hover .wt-st-anim-rage { animation: stRage 0.22s linear infinite; }
    .wt-sticker-btn:hover .wt-st-anim-munch { animation: stMunch 0.45s ease-in-out infinite; }
    .wt-sticker-btn:hover .wt-st-anim-sleep { animation: stSleep 1.2s ease-in-out infinite; }
    .wt-sticker-btn:hover .wt-st-anim-clap { animation: stBounce 0.4s ease-in-out infinite; }

    @keyframes stBounce { 0%, 100% { transform: translateY(0) scale(1); } 50% { transform: translateY(-5px) scale(1.06, 0.96); } }
    @keyframes stShake { 0%, 100% { transform: rotate(0deg); } 25% { transform: rotate(-9deg) translateY(-2px); } 75% { transform: rotate(9deg) translateY(-2px); } }
    @keyframes stShiver { 0%, 100% { transform: translateX(0); } 25% { transform: translateX(-2px); } 75% { transform: translateX(2px); } }
    @keyframes stPop { 0%, 100% { transform: scale(1); } 40% { transform: scale(1.18); } }
    @keyframes stPulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.14); } }
    @keyframes stWiggle { 0%, 100% { transform: rotate(0deg); } 30% { transform: rotate(-6deg); } 70% { transform: rotate(6deg); } }
    @keyframes stSway { 0%, 100% { transform: rotate(-5deg); } 50% { transform: rotate(5deg); } }
    @keyframes stRage { 0%, 100% { transform: translate(0, 0) scale(1.05); } 25% { transform: translate(-2px, 1px) scale(1.08); } 50% { transform: translate(2px, -1px) scale(1.06); } 75% { transform: translate(-1px, -2px) scale(1.08); } }
    @keyframes stMunch { 0%, 100% { transform: scaleY(1); } 50% { transform: scaleY(0.92) translateY(2px); } }
    @keyframes stSleep { 0%, 100% { transform: translateY(0) rotate(-3deg); } 50% { transform: translateY(-3px) rotate(3deg); } }

    .wt-react-emoji {
        font-size: 21px;
        width: 100%;
        height: 38px;
        border-radius: 10px;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: transform 0.12s, background-color 0.12s;
    }

    .wt-react-emoji:hover {
        background: rgba(255, 255, 255, 0.14);
        transform: scale(1.22);
    }

    .wt-unread-badge {
        position: absolute;
        top: 4px;
        right: 4px;
        min-width: 16px;
        height: 16px;
        padding: 0 4px;
        border-radius: 99px;
        background: var(--slider-button-active-color, var(--accent-deep));
        color: #fff;
        font-size: 10px;
        font-weight: 700;
        display: flex;
        align-items: center;
        justify-content: center;
        box-sizing: border-box;
    }

    .container {
        width: 100%;
    }

    .right-content {
        margin-left: auto;
        margin-right: 10px;
    }

    .volume-input {
        appearance: none;
        width: 96px;
        height: 5px;
        border-radius: 9999px;
        background: linear-gradient(90deg, var(--accent-color) var(--volume-position, 0), rgba(255, 255, 255, 0.22) var(--volume-position, 0));
        cursor: pointer;
    }

    .volume-input::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        width: 13px;
        height: 13px;
        border-radius: 9999px;
        background: #ffffff;
        border: 2px solid var(--accent-color);
        box-shadow: 0 0 8px rgba(var(--accent-rgb), 0.65);
    }

    .timeline-seg {
        position: absolute;
        top: 0;
        bottom: 0;
        pointer-events: none;
        border-radius: 2px;
        opacity: 0.78;
        z-index: 2;
    }

    .timeline-seg-op {
        background: rgba(168, 85, 247, 0.65);
    }

    .timeline-seg-ed {
        background: rgba(245, 158, 11, 0.65);
    }

    .timeline-preview {
        position: absolute;
        bottom: 22px;
        transform: translateX(-50%);
        align-items: center;
        gap: 4px;
        padding: 4px;
        border-radius: 10px;
        background: rgba(14, 14, 20, 0.94);
        border: 1px solid rgba(255, 255, 255, 0.16);
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.6);
        pointer-events: none;
        z-index: 12;
    }

    .timeline-preview-canvas {
        width: 160px;
        height: 90px;
        border-radius: 7px;
        display: block;
        background: #0d0d12;
    }

    .timeline-preview-time {
        font-size: 11.5px;
        font-weight: 700;
        color: #f4f2f8;
        padding: 0 6px 2px;
    }

    .skip-segment-btn {
        position: absolute;
        right: 20px;
        bottom: 158px;
        z-index: 15;
        padding: 10px 18px;
        border-radius: 999px;
        background: rgba(18, 17, 25, 0.92);
        backdrop-filter: blur(6px);
        border: 1px solid rgba(var(--accent-rgb), 0.55);
        color: #fff;
        font-size: 13.5px;
        font-weight: 700;
        box-shadow: 0 10px 26px rgba(0, 0, 0, 0.5);
        cursor: pointer;
        transition: transform 0.15s ease, background 0.15s ease;
    }

    .skip-segment-btn:hover {
        background: linear-gradient(135deg, var(--accent-color), var(--accent-hover));
        border-color: transparent;
        transform: translateY(-2px);
    }

    .skip-toast {
        position: absolute;
        right: 20px;
        bottom: 158px;
        z-index: 15;
        padding: 8px 16px;
        border-radius: 999px;
        background: rgba(18, 17, 25, 0.88);
        border: 1px solid rgba(46, 204, 113, 0.45);
        color: #7ee3a2;
        font-size: 13px;
        font-weight: 700;
        pointer-events: none;
    }

    .switch-toast {
        position: absolute;
        top: 24px;
        right: 26px;
        z-index: 26;
        padding: 9px 16px;
        border-radius: 999px;
        background: rgba(16, 15, 23, 0.92);
        backdrop-filter: blur(6px);
        border: 1px solid rgba(var(--accent-rgb), 0.48);
        color: #fff;
        font-size: 13px;
        font-weight: 700;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
        pointer-events: none;
    }

    .next-ep-card {
        position: absolute;
        right: 20px;
        bottom: 158px;
        z-index: 16;
        align-items: center;
        gap: 12px;
        padding: 10px 12px;
        border-radius: 16px;
        background: rgba(16, 15, 23, 0.94);
        backdrop-filter: blur(6px);
        border: 1px solid rgba(255, 255, 255, 0.14);
        box-shadow: 0 14px 36px rgba(0, 0, 0, 0.58);
        max-width: 340px;
    }

    .next-ep-thumb {
        width: 58px;
        height: 82px;
        border-radius: 10px;
        object-fit: cover;
        flex-shrink: 0;
    }

    .next-ep-info {
        gap: 5px;
        min-width: 190px;
    }

    .next-ep-kicker {
        font-size: 11.5px;
        font-weight: 700;
        color: var(--accent-soft-hex);
        text-transform: uppercase;
        letter-spacing: 0.03em;
    }

    .next-ep-title {
        font-size: 14px;
        font-weight: 700;
        color: #fff;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: 240px;
    }

    .next-ep-bar {
        width: 100%;
        height: 4px;
        border-radius: 99px;
        background: rgba(255, 255, 255, 0.14);
        overflow: hidden;
    }

    .next-ep-bar-fill {
        height: 100%;
        background: linear-gradient(90deg, var(--accent-color), var(--accent-soft-hex));
        transition: width 0.25s linear;
    }

    .next-ep-actions {
        gap: 8px;
        margin-top: 2px;
    }

    .next-ep-btn {
        height: 30px;
        padding: 0 12px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.1);
        color: #ece9f4;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
    }

    .next-ep-btn.primary {
        background: linear-gradient(135deg, var(--accent-color), var(--accent-hover));
        color: #fff;
    }

    .next-ep-btn:hover {
        filter: brightness(1.1);
    }
</style>
