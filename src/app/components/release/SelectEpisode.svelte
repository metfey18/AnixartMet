<script>
    import Preloader from "../gui/Preloader.svelte";
    import { createEventDispatcher, onDestroy } from "svelte";
    import { getEpisodePlayback } from "../../episodePlayback.js";
    import { getPositionsMapForRelease } from "../../playbackPositions.js";
    import { localStorageWritable } from "@babichjacob/svelte-localstorage";
    import DropdownButton from "../buttons/DropdownButton.svelte";

    const dispatch = createEventDispatcher();

    export let args;
    export let showed;

    let currentDubberId,
        currentSourceId,
        currentSourceName,
        playingSettings,
        episodes;

    let dubberList = [];
    let playbackError = null;
    let selectionRequest = 0;
    let resolvingPlayback = false;
    let playbackLookup;
    let savedPositions = getPositionsMapForRelease(args?.id);
    let highlightEpisodePosition = args?.highlightEpisodePosition ?? (() => {
        let bestPos = null;
        let bestTs = 0;
        for (const [pos, entry] of Object.entries(savedPositions || {})) {
            const ts = Number(entry?.updatedAt || 0);
            if (ts >= bestTs) {
                bestTs = ts;
                bestPos = Number(pos);
            }
        }
        return bestPos;
    })();
    let backgroundModal = document.querySelector(".modal-background");

    function scrollToHighlighted(node, isTarget) {
        if (isTarget) {
            requestAnimationFrame(() => {
                setTimeout(() => node?.scrollIntoView?.({ block: "center", behavior: "smooth" }), 120);
            });
        }
    }

    anixApi.episode.types(args.id).then((v) => {
        if (selectionRequest !== 0) return;
        const preferredDubberId = getPreferredDubberId(v.types);
        if (preferredDubberId !== null) {
            selectDubber(preferredDubberId);
        } else {
            episodes = { episodes: [] };
        }
        dubberList = v.types.map((x) => ({
            label: x.name,
            value: x.id,
            icon:
                x.icon == "" || !x.icon
                    ? "./assets/icons/defaultDubber.svg"
                    : x.icon,
            description: `${x.view_count} просмотров | ${x.episodes_count} эпизодов`,
        }));
    }).catch(() => {
        if (selectionRequest === 0) {
            episodes = { episodes: [] };
            playbackError = "Не удалось загрузить озвучки";
        }
    });

    let sourceList = {
        sources: [],
    };

    const playingSettingsRaw = localStorageWritable(
        "playingSettings",
        utils.playingDefaultSettings,
    );

    const unsubscribe = playingSettingsRaw.subscribe((value) => {
        playingSettings = value;
    });

    onDestroy(() => {
        selectionRequest++;
        playbackLookup?.abort();
        unsubscribe();
    });

    $: favoriteSourceName =
        utils.sourceValues.find((x) => x.value === playingSettings?.defaultSource)
            ?.label ?? null;

    function getPreferredDubberId(types) {
        if (!types.length) return null;
        if (!playingSettings?.rememberSelection) return types[0].id;

        const rememberedDubber =
            types.find((x) => x.id == playingSettings?.lastDubberId) ??
            types.find((x) => x.name == playingSettings?.lastDubberName);

        return rememberedDubber?.id ?? types[0].id;
    }

    function getPreferredSource(sources) {
        if (!sources.length) return null;

        if (playingSettings?.rememberSelection) {
            const rememberedSource =
                sources.find((x) => x.id == playingSettings?.lastSourceId) ??
                sources.find((x) => x.name == playingSettings?.lastSourceName);

            if (rememberedSource) {
                return rememberedSource;
            }
        }

        const matchedDefaultSource = sources.find(
            (x) => x.name == favoriteSourceName,
        );

        return matchedDefaultSource ?? sources[0];
    }

    async function selectDubber(id) {
        const request = ++selectionRequest;
        playbackLookup?.abort();
        currentDubberId = id;
        currentSourceId = null;
        sourceList = { sources: [] };
        playbackError = null;
        resolvingPlayback = false;
        episodes = null;
        try {
            const result = await anixApi.episode.sources(args.id, id);
            if (request !== selectionRequest) return;
            if (!Array.isArray(result.sources)) throw new Error("Missing sources");
            sourceList = result;
            selectSource(getPreferredSource(result.sources)?.id ?? null);
        } catch {
            if (request !== selectionRequest) return;
            episodes = { episodes: [] };
            playbackError = "Не удалось загрузить источники";
        }
    }

    function selectSource(src) {
        selectionRequest++;
        playbackLookup?.abort();
        playbackError = null;
        resolvingPlayback = false;
        currentSourceId = src;
        currentSourceName = sourceList.sources.find((x) => x.id == src)?.name;
        episodes = getEpisodes();
    }

    function setTitle(title) {
        dispatch("setTitle", title);
    }

    async function getEpisodes() {
        if (!currentDubberId || !currentSourceId) {
            return { episodes: [] };
        }

        const source = sourceList.sources.find((item) => item.id === currentSourceId);
        const result = await anixApi.episode.episodes(
            args.id,
            currentDubberId,
            currentSourceId,
        );
        if (!Array.isArray(result.episodes)) throw new Error("Missing episodes");
        return {
            ...result,
            episodes: result.episodes.map((episode) => episode.source?.name ? episode : { ...episode, source }),
        };
    }
</script>

{#snippet baseCard(x, clickCallback)}
    {@const saved = savedPositions[String(x.position)]}
    {@const isHighlighted = highlightEpisodePosition != null && Number(x.position) === Number(highlightEpisodePosition)}
    {@const pct = saved && saved.duration > 0 ? Math.min(100, Math.round((saved.currentTime / saved.duration) * 100)) : 0}
    <button
        class="base-card"
        class:base-card-highlight={isHighlighted}
        use:scrollToHighlighted={isHighlighted}
        onclick={clickCallback}
    >
        <div class="base-card-name">
            {x.name}
        </div>
        <div class="right-menu flex-row">
            {#if isHighlighted}
                <span class="resume-highlight-badge">Продолжить</span>
            {/if}
            {#if saved}
                <span class="saved-time-badge">
                    {utils.returnFormatedTime(saved.currentTime)}{saved.duration > 0 ? ` / ${utils.returnFormatedTime(saved.duration)}` : ""}
                </span>
            {/if}
            {#if x.is_watched}
                <img src="./assets/icons/checkmark.svg" alt="check" />
            {/if}
        </div>
        {#if pct > 0}
            <div class="saved-progress-bar" style="width: {pct}%"></div>
        {/if}
    </button>
{/snippet}

<div class="modal-title">
    <span class="title">Выбор эпизода</span>
    <div class="modal-buttons flex-row">
        <DropdownButton
            placeholder="Озвучка"
            bind:values={dubberList}
            value={currentDubberId}
            onChange={(e, v) => {
                selectDubber(v);
            }}
            height={35}
            width={280}
            outsideElement={backgroundModal}
        />
        <DropdownButton
            placeholder="Источник"
            values={sourceList.sources.map((x) => ({
                label: x.name,
                value: x.id,
                description: `${x.episodes_count} эпизодов`,
            }))}
            value={currentSourceId}
            onChange={(e, v) => selectSource(v)}
            height={35}
            width={150}
            outsideElement={backgroundModal}
        />
    </div>
</div>
<div class="modal-content">
    {#if playbackError}
        <p role="status">{playbackError}</p>
    {/if}
    {#if resolvingPlayback}
        <Preloader />
    {/if}
    {#key currentSourceId}
        {#if episodes}
            {#await episodes}
                <div class="center">
                    <Preloader />
                </div>
            {:then i}
                {#if !i.episodes.length && !playbackError}
                    <p role="status">Нет доступных серий</p>
                {/if}
                {#each i.episodes as d}
                    {@render baseCard(d, async () => {
                        const request = ++selectionRequest;
                        playbackLookup?.abort();
                        const lookup = new AbortController();
                        playbackLookup = lookup;
                        resolvingPlayback = true;
                        playbackError = null;
                        const playback = await getEpisodePlayback(
                            d.url, currentSourceName, playingSettings.defaultQuality, lookup.signal,
                        ).catch(() => null);
                        if (request !== selectionRequest) return;
                        playbackLookup = null;
                        resolvingPlayback = false;
                        if (!playback) {
                            playbackError = "Не удалось получить ссылку на серию";
                            return;
                        }

                        updateViewportComponent(11, {
                            src: playback.src,
                            currentQuality: playback.quality,
                            avaliableQuality: playback.qualities,
                            release: args,
                            episodes: i.episodes,
                            currentEpisode: d,
                            episodeSource: sourceList.sources.find(x => x.id === currentSourceId),
                        });
                    })}
                {/each}
            {:catch}
                <p role="status">Не удалось загрузить серии</p>
            {/await}
        {:else}
            <div class="center">
                <Preloader />
            </div>
        {/if}
    {/key}
</div>

<style>
    .center {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        height: 100%;
    }

    .modal-buttons {
        width: fit-content;
        margin-right: 25px;
        gap: 10px;
    }

    .modal-title {
        flex-direction: row;
        align-items: center;
        justify-content: space-between;
    }

    .base-card {
        display: flex;
        flex-direction: row;
        align-items: center;
        cursor: pointer;
        height: 40px;
        min-height: 40px;
        border-radius: 7px;
        position: relative;
        overflow: hidden;
    }

    .saved-time-badge {
        font-size: 12px;
        font-weight: 600;
        color: var(--accent-soft-hex);
        background: rgba(var(--accent-deep-rgb), 0.16);
        padding: 2px 8px;
        border-radius: 6px;
        margin-right: 8px;
        white-space: nowrap;
    }

    .saved-progress-bar {
        position: absolute;
        left: 0;
        bottom: 0;
        height: 3px;
        background: var(--accent-deep);
        border-radius: 2px;
        pointer-events: none;
    }

    .base-card:hover {
        background-color: var(--select-button-color);
    }

    .base-card-highlight {
        background: rgba(var(--accent-rgb), 0.14);
        border: 1px solid rgba(var(--accent-rgb), 0.52);
        box-shadow: 0 0 14px rgba(var(--accent-rgb), 0.22);
    }

    .resume-highlight-badge {
        font-size: 11px;
        font-weight: 700;
        color: #fff;
        background: linear-gradient(135deg, var(--accent-color), var(--accent-hover));
        padding: 2px 8px;
        border-radius: 6px;
        margin-right: 8px;
        white-space: nowrap;
    }

    .base-card-name {
        margin-left: 10px;
        font-size: 18px;
        font-weight: bold;
        color: var(--main-text-color);
        display: flex;
        flex-direction: column;
    }

    .right-menu {
        margin-left: auto;
        margin-right: 0;
        justify-items: center;
    }
</style>
