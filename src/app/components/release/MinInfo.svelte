<script>
    export let release;

    function returnFlag(i) {
        switch (i) {
            case "Япония": return "./assets/icons/japan.svg";
            case "Китай": return "./assets/icons/china.svg";
        }
    }

    function splitNames(value) {
        if (!value || typeof value !== "string") return [];
        return value
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
    }

    function openSearch(query, searchBy = 0) {
        const clean = String(query || "").trim();
        if (!clean) return;
        window.updateViewportComponent(5, {
            query: clean,
            searchMode: "releases",
            searchBy,
        });
    }

    function openHomeCategory(categoryId) {
        if (categoryId === 2) {
            window.updateViewportComponent(0, { typeReleases: 4 });
        }
    }
</script>

{#snippet minInfoItem(icon, text)}
<div class="release-minInfo-item flex-row">
    <div class="minInfo-icon">
        <img src="{icon}" alt="minInfoIcon" width="37px" height="22px">
    </div>
    <div class="minInfo-text">{text}</div>
</div>
{/snippet}

<div class="release-minInfo flex-column">
    {#if release.country != "" && release.country != null}
        {@render minInfoItem(returnFlag(release.country), `${release.country}${!release.year ? "" : `, ${release.year} г.`}`)}
    {/if}

    {@render minInfoItem("./assets/icons/episode.svg", `${utils.returnEpisodeString(release)} эп. по ~${release.duration} мин.`)}

    <div class="release-minInfo-item flex-row">
        <div class="minInfo-icon">
            <img src="./assets/icons/status.svg" alt="minInfoIcon" width="37px" height="22px">
        </div>
        <div class="minInfo-text">
            {#if release.category?.id === 2}
                <button type="button" class="minInfo-link" onclick={() => openHomeCategory(2)}>
                    {release.category.name}
                </button>
            {:else}
                {release.category?.name ?? ""}
            {/if}
            {#if release.status?.name}
                <span>, {release.status.name}</span>
            {/if}
        </div>
    </div>

    {#if release.studio || release.author || release.director}
        <div class="release-minInfo-item flex-row">
            <div class="minInfo-icon">
                <img src="./assets/icons/studio.svg" alt="minInfoIcon" width="37px" height="22px">
            </div>
            <div class="minInfo-text minInfo-links-wrap">
                {#if release.studio}
                    <span class="minInfo-prefix">Студия:</span>
                    {#each splitNames(release.studio) as name, i}
                        <button
                            type="button"
                            class="minInfo-link"
                            title="Все аниме студии {name}"
                            onclick={() => openSearch(name, 1)}
                        >{name}</button>{#if i < splitNames(release.studio).length - 1}<span>, </span>{/if}
                    {/each}
                {/if}
                {#if release.author}
                    {#if release.studio}<span> · </span>{/if}
                    <span class="minInfo-prefix">Автор:</span>
                    {#each splitNames(release.author) as name, i}
                        <button
                            type="button"
                            class="minInfo-link"
                            title="Все аниме автора {name}"
                            onclick={() => openSearch(name, 3)}
                        >{name}</button>{#if i < splitNames(release.author).length - 1}<span>, </span>{/if}
                    {/each}
                {/if}
                {#if release.director}
                    {#if release.studio || release.author}<span> · </span>{/if}
                    <span class="minInfo-prefix">Режиссёр:</span>
                    {#each splitNames(release.director) as name, i}
                        <button
                            type="button"
                            class="minInfo-link"
                            title="Все аниме режиссёра {name}"
                            onclick={() => openSearch(name, 2)}
                        >{name}</button>{#if i < splitNames(release.director).length - 1}<span>, </span>{/if}
                    {/each}
                {/if}
            </div>
        </div>
    {/if}

    {#if release.genres != null && release.genres != ""}
        {@render minInfoItem("./assets/icons/genres.svg", `${release.genres}`)}
    {/if}
</div>

<style>
    .release-minInfo {
        max-width: 433px;
        float: right;
    }

    .release-minInfo-item {
        margin-bottom: 6px;
        align-items: flex-start;
    }

    .minInfo-icon {
        margin-right: 8px;
        flex-shrink: 0;
        padding-top: 2px;
    }

    .minInfo-links-wrap {
        line-height: 1.5;
    }

    .minInfo-prefix {
        color: var(--third-text-color);
        margin-right: 3px;
    }

    .minInfo-link {
        background: transparent;
        border: none;
        padding: 0;
        color: var(--main-text-color);
        font: inherit;
        text-decoration: underline;
        text-decoration-color: rgba(var(--accent-deep-rgb), 0.45);
        text-underline-offset: 3px;
        cursor: pointer;
        transition: color 0.16s ease, text-decoration-color 0.16s ease;
    }

    .minInfo-link:hover {
        color: var(--accent-soft-hex);
        text-decoration-color: var(--accent-soft-hex);
    }
</style>