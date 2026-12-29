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
    <div class="flex-column">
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
        margin-left: 14px;
        margin-bottom: 12px;
        margin-top: 12px;
        margin-right: 14px;
        padding: 12px 16px;
        border-radius: 18px;
        border: 1px solid transparent;
        transition: transform 0.26s cubic-bezier(0.22, 1, 0.36, 1),
                    background-color 0.24s ease,
                    border-color 0.24s ease,
                    box-shadow 0.26s ease;
    }

    anime-full-row-card:hover {
        cursor: pointer;
        transform: translateY(-4px);
        background-color: rgba(255, 255, 255, 0.055);
        border-color: rgba(200, 225, 255, 0.22);
        box-shadow: 0 12px 28px rgba(0, 0, 0, 0.32),
                    0 0 18px rgba(170, 215, 255, 0.14);
    }

    anime-full-row-card:hover :global(.anime-poster img) {
        transform: scale(1.045);
        filter: brightness(1.07);
    }

    anime-full-row-card:hover :global(.poster-snow-cap) {
        transform: translateY(-3px) scale(1.045);
        filter: drop-shadow(0 4px 10px rgba(195, 230, 255, 0.85));
    }

    anime-full-row-card:hover .anime-item-title {
        color: #fff;
    }

    .anime-item-title {
        font-size: var(--anime-full-row-title-size);
        font-weight: var(--anime-full-row-title-weight);
        color: var(--main-text-color);
        margin-bottom: 5px;
    }

    .anime-item-epCount {
        font-size: var(--anime-full-row-epCount-size);
        color: var(--third-text-color);
        font-weight: var(--anime-full-row-epCount-weight);
        margin-bottom: 10px;
        align-items: center;
    }

    :global(.dot) {
        margin-left: 5px;
        margin-right: 5px;
    }

    .full-row-anime-poster {
        margin-right: 25px;
    }

    .anime-item-description {
        font-size: var(--anime-full-row-description-size);
        color: var(--third-text-color);
        line-height: var(--anime-full-row-description-line-height);
        font-weight: var(--anime-full-row-description-weight);
    }
</style>
