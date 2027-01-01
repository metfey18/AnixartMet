<script>
    import AnimePoster from "../release/AnimePoster.svelte";
    import Dot from "./Dot.svelte";

    export let anime;
    export let currentRelease;
</script>

<button class="related-anime-item" onclick={() => updateViewportComponent(8, { id: anime.id })}>
    <AnimePoster size={{ width: 57, height: 84 }} posterInfo={{poster: anime.image, title: anime.title}} shadow={true} borderRadius={10} />
    <div class="related-anime-item-info">
        {#if currentRelease}
            <div class="related-anime-item-title">{anime.title_ru} <Dot size={{width: 4, height: 4}} color="--main-text-color"/> Вы здесь.</div>
        {:else}
            <div class="related-anime-item-title">{anime.title_ru}</div>
        {/if}
        
        {#if anime.status.id !== 3}
            <div class="related-anime-item-date">{anime.year} г. <Dot size={{width: 3, height: 3}}/> {anime.grade.toFixed(2)} ★</div>
        {/if}
        <div class="related-anime-item-type">{anime.category.name}</div>
    </div>
</button>

<style>
    .related-anime-item {
        --poster-scale: calc(0.55 + 0.45 * var(--release-scale, 1));
        display: flex;
        flex-direction: row;
        margin-bottom: calc(10px * var(--poster-scale));
    }

    .related-anime-item-title {
        font-size: calc(16px * var(--poster-scale));
        font-weight: bold;
        color: var(--main-text-color);
        margin-bottom: calc(5px * var(--poster-scale));
        cursor: pointer;
        display: flex;
        flex-direction: row;
        align-items: center;
        text-align: left;
    }

    .related-anime-item-type {
        display: flex;
        font-size: calc(14px * var(--poster-scale));
        color: var(--main-text-color);
        font-weight: bold;
        margin-bottom: calc(10px * var(--poster-scale));
        background-color: var(--alt-background-color);
        border-radius: calc(6px * var(--poster-scale));
        justify-content: center;
        min-width: calc(80px * var(--poster-scale));
        padding: 0 calc(8px * var(--poster-scale));
        height: calc(27px * var(--poster-scale));
        align-items: center;
        width: fit-content;
    }

    .related-anime-item-info {
        display: flex;
        flex-direction: column;
        margin-left: calc(17px * var(--poster-scale));
        min-width: 0;
    }

    .related-anime-item-date {
        display: flex;
        font-size: calc(14px * var(--poster-scale));
        color: var(--secondary-text-color);
        font-weight: bold;
        margin-bottom: calc(5px * var(--poster-scale));
        align-items: center;
    }
</style>