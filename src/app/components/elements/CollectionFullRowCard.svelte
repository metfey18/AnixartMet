<script>
    import Icon from "./Icon.svelte";
    import BookmarkIcon from "../../icons/bookmark.svg";
    import CommentIcon from "../../icons/comment.svg";
    import Dot from "./Dot.svelte";

    export let collection;
</script>

<collection-full-row-card class="flex-row" onclick={() => updateViewportComponent(12, { id: collection.id })}>
    <div class="full-row-collection-poster">
        <img src={collection.image} alt="CollectionPoster" class="collection-poster">
    </div>
    <div class="collection-info flex-column">
        <span class="collection-title">{collection.title}</span>
        <div class="collection-counts flex-row">
            <Icon src={BookmarkIcon} varColor="--secondary-text-color" size={{width: 12, height: 12}}/>
            <span>{collection.favorites_count}</span>
            <Dot size={{width: 4, height: 4}}/>
            <Icon src={CommentIcon} varColor="--secondary-text-color" size={{width: 15, height: 15}}/>
            <span>{collection.comment_count}</span>
        </div>
        <span class="collection-description">{collection.description.length > 600 ? collection.description.slice(0, 600) + "..." : collection.description}</span>
    </div>
</collection-full-row-card>

<style>
    collection-full-row-card {
        margin: calc(16px * var(--release-scale, 1)) 20px;
    }

    collection-full-row-card:hover {
        cursor: pointer;
    }

    .full-row-collection-poster {
        flex-shrink: 0;
    }

    .full-row-collection-poster img{
        width: calc(400px * var(--release-scale, 1));
        max-width: 48vw;
        aspect-ratio: 400 / 224;
        height: auto;
        object-fit: cover;
        border-radius: calc(15px * var(--release-scale, 1));
    }

    .collection-info {
        margin-left: calc(20px * var(--release-scale, 1));
        flex: 1;
        min-width: 0;
    }

    .collection-title {
        margin-top: calc(5px * var(--release-scale, 1));
        font-size: calc(var(--anime-full-row-title-size) * (0.45 + 0.55 * var(--release-scale, 1)));
        font-weight: var(--anime-full-row-title-weight);
        color: var(--main-text-color);
    }

    .collection-counts {
        margin-top: calc(10px * var(--release-scale, 1));
        align-items: center;
    }

    .collection-counts span {
        margin-left: calc(5px * var(--release-scale, 1));
        font-size: calc(var(--anime-full-row-epCount-size) * (0.55 + 0.45 * var(--release-scale, 1)));
        font-weight: var(--anime-full-row-epCount-weight);
        color: var(--secondary-text-color);
    }

    .collection-description {
        font-size: calc(var(--anime-full-row-description-size) * (0.55 + 0.45 * var(--release-scale, 1)));
        color: var(--third-text-color);
        line-height: var(--anime-full-row-description-line-height);
        font-weight: var(--anime-full-row-description-weight);
        margin-top: calc(10px * var(--release-scale, 1));
        display: -webkit-box;
        -webkit-line-clamp: var(--release-desc-lines, 6);
        line-clamp: var(--release-desc-lines, 6);
        -webkit-box-orient: vertical;
        overflow: hidden;
    }
</style>