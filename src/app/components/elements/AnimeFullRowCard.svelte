<script>
    import AnimePoster from "../release/AnimePoster.svelte";
    import Dot from "./Dot.svelte";
    export let inModal = false;

    export let anime;

    $: hasHistoryInfo = Boolean(anime?.last_view_episode);
    $: showRating =
        !hasHistoryInfo &&
        typeof anime?.grade === "number" &&
        utils.returnEpisodeString(anime) != "?" &&
        anime?.status?.id !== 3;
</script>

<anime-full-row-card class="flex-row" onclick={() => updateViewportComponent(8, { id: anime.id })}>
    <div class="full-row-anime-poster">
        <AnimePoster size={{ width: 140, height: 205 }} zIndex={inModal ? 2 : 0} posterInfo={{poster: anime.image, title: anime.title ?? anime.title_ru}} shadow={true} borderRadius={20} posterStyle={anime.profile_list_status ?? 0}/>
    </div>
    <div class="anime-full-row-body flex-column">
        <div class="anime-item-title">{anime.title_ru}</div>
        <slot></slot>
        <div class="anime-item-epCount flex-row">
            {#if hasHistoryInfo}
                {anime.last_view_episode.name}
                {#if anime.last_view_timestamp}
                    <Dot size={{width: 4, height: 4}} />
                    {utils.returnTimeString(anime.last_view_timestamp * 1000)}
                {/if}
            {:else}
                {utils.returnEpisodeString(anime)} эп.
                {#if showRating}
                    <Dot size={{width: 4, height: 4}} />
                    {anime.grade.toFixed(2)} ★
                {/if}
            {/if}
        </div>
        {#if anime.description}
            <div class="anime-item-description">{anime.description}...</div>
        {/if}
    </div>
</anime-full-row-card>

<style>
    anime-full-row-card {
        margin: calc(8px * var(--release-scale, 1)) 18px;
        padding: calc(14px * var(--release-scale, 1)) calc(18px * var(--release-scale, 1));
        border-radius: calc(20px * var(--release-scale, 1));
        border: 1px solid rgba(255, 255, 255, 0.04);
        background-color: rgba(255, 255, 255, 0.018);
        align-items: flex-start;
        transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1),
                    background-color 0.22s ease,
                    border-color 0.22s ease,
                    box-shadow 0.24s ease;
    }

    anime-full-row-card:hover {
        cursor: pointer;
        transform: translateY(-3px);
        background-color: rgba(255, 255, 255, 0.055);
        border-color: rgba(255, 110, 148, 0.3);
        box-shadow: 0 14px 32px rgba(0, 0, 0, 0.38),
                    0 0 20px rgba(var(--accent-rgb), 0.12);
    }

    anime-full-row-card:hover :global(.anime-poster img) {
        transform: scale(1.045);
    }

    anime-full-row-card:hover :global(.poster-snow-cap) {
        transform: translateY(calc(-3px * var(--release-scale, 1))) scale(1.045);
    }

    anime-full-row-card:hover .anime-item-title {
        color: #fff;
    }

    .anime-full-row-body {
        flex: 1;
        min-width: 0;
    }

    .anime-item-title {
        font-size: calc(var(--anime-full-row-title-size) * (0.45 + 0.55 * var(--release-scale, 1)));
        font-weight: var(--anime-full-row-title-weight);
        color: var(--main-text-color);
        letter-spacing: -0.015em;
        line-height: 1.28;
        margin-bottom: calc(6px * var(--release-scale, 1));
        transition: color 0.18s ease;
    }

    .anime-item-epCount {
        font-size: calc(var(--anime-full-row-epCount-size) * (0.55 + 0.45 * var(--release-scale, 1)));
        color: var(--secondary-text-color);
        font-weight: var(--anime-full-row-epCount-weight);
        margin-bottom: calc(10px * var(--release-scale, 1));
        align-items: center;
    }

    :global(.dot) {
        margin-left: calc(6px * var(--release-scale, 1));
        margin-right: calc(6px * var(--release-scale, 1));
    }

    .full-row-anime-poster {
        --poster-scale: var(--release-scale, 1);
        margin-right: calc(24px * var(--release-scale, 1));
        flex-shrink: 0;
    }

    .anime-item-description {
        font-size: calc(var(--anime-full-row-description-size) * (0.55 + 0.45 * var(--release-scale, 1)));
        color: var(--third-text-color);
        line-height: var(--anime-full-row-description-line-height);
        font-weight: var(--anime-full-row-description-weight);
        display: -webkit-box;
        -webkit-line-clamp: var(--release-desc-lines, 6);
        line-clamp: var(--release-desc-lines, 6);
        -webkit-box-orient: vertical;
        overflow: hidden;
    }
</style>
