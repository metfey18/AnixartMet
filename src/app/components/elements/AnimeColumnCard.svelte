<script>
    import AnimePoster from "../release/AnimePoster.svelte";
    import Dot from "./Dot.svelte";

    export let anime;
</script>

<anime-column-card class="flex-column" onclick={() => updateViewportComponent(8, { id: anime.id })}>
    <div class="full-column-anime-poster">
        <AnimePoster size={{ width: 169, height: 242 }} posterInfo={{poster: anime.image, title: anime.title}} shadow={true} borderRadius={20} posterStyle={anime.profile_list_status ?? 0}/>
    </div>
    <div class="anime-item-title">{anime.title_ru}</div>
    <slot></slot>
    <div class="anime-item-epCount flex-row">{utils.returnEpisodeString(anime)} эп. {#if utils.returnEpisodeString(anime) != "?" && anime.status?.id !== 3}<Dot size={{width: 4, height: 4}} />{anime.grade.toFixed(2)} ★{/if}</div>
</anime-column-card>

<style>
    anime-column-card {
        margin-left: calc(20px * var(--release-scale, 1));
        margin-bottom: calc(20px * var(--release-scale, 1));
        margin-top: calc(20px * var(--release-scale, 1));
        margin-right: calc(20px * var(--release-scale, 1));
        max-width: calc(169px * var(--release-scale, 1));
    }

    anime-column-card:hover {
        cursor: pointer;
    }

    .anime-item-title {
        font-size: calc(14px * (0.45 + 0.55 * var(--release-scale, 1)));
        color: var(--main-text-color);
        font-weight: 600;
        margin-bottom: 5px;
        cursor: pointer;
    }

    .anime-item-epCount {
        font-size: calc(var(--anime-full-row-epCount-size) * (0.55 + 0.45 * var(--release-scale, 1)));
        color: var(--third-text-color);
        font-weight: var(--anime-full-row-epCount-weight);
        margin-bottom: 10px;
        align-items: center;
    }

    :global(.dot) {
        margin-left: 5px;
        margin-right: 5px;
    }

    .full-column-anime-poster {
        margin-bottom: 10px;
        max-width: calc(169px * var(--release-scale, 1));
    }

    .full-column-anime-poster :global(.anime-poster),
    .full-column-anime-poster :global(.anime-poster img),
    .full-column-anime-poster :global(.anime-poster-skeleton) {
        width: calc(169px * var(--release-scale, 1)) !important;
        height: calc(242px * var(--release-scale, 1)) !important;
    }
</style>