<script>
    import AnimeRowItem from "../components/elements/AnimeFullRowCard.svelte";
    import MetaInfo from "../components/gui/MetaInfo.svelte";
    import Preloader from "../components/gui/Preloader.svelte";
    import BaseMainButton from "../components/buttons/BaseMainButton.svelte";
    import RandomAnimeModal from "../components/discover/RandomAnimeModal.svelte";

    let showRandomModal = false;

    function buildFilterArgs(type) {
        switch (Number(type)) {
            case 1:
                return { sort: 0, status_id: 2, category_id: null };
            case 2:
                return { sort: 0, status_id: 3, category_id: null };
            case 3:
                return { sort: 0, status_id: 1, category_id: null };
            case 4:
                return { sort: 0, status_id: null, category_id: 2 };
            default:
                return { sort: 0, status_id: null, category_id: null };
        }
    }

    export let args;
    let page = 0;
    let filterArgs = buildFilterArgs(args?.typeReleases ?? 0);
    let allData = [];
    let updateInfo = false;
    let lastPage = 0;
    const releaseIds = new Set();
    let firstData = loadFirstPage();

    async function fetchPage(pageNumber) {
        const result = await anixApi.filter.get(filterArgs, pageNumber, true);
        if (result.code !== 0 || !Array.isArray(result.content)) {
            throw new Error("Anixart catalog request failed");
        }
        return result;
    }

    function acceptPage({ content, total_page_count: totalPages }, pageNumber) {
        const releases = content.filter(({ id }) => {
            if (releaseIds.has(id)) return false;
            releaseIds.add(id);
            return true;
        });
        if (!releases.length) lastPage = pageNumber;
        else if (Number.isInteger(totalPages) && totalPages > pageNumber) lastPage = totalPages - 1;
        return releases;
    }

    function loadFirstPage() {
        const request = fetchPage(0).then(result => {
            if (firstData !== request) return [];
            lastPage = Infinity;
            return acceptPage(result, 0);
        });
        return request;
    }

    function setReleasesType(type) {
        if (args.typeReleases === type) return;
        let viewport = document.getElementById("viewport");

        args.typeReleases = type;
        page = 0;
        lastPage = 0;
        allData = [];
        updateInfo = false;
        releaseIds.clear();
        filterArgs = buildFilterArgs(type);

        firstData = loadFirstPage();
        viewport.scrollTop = 0;
    }

    setViewportScrollEvent(async (e) => {
        if (
            e.srcElement.scrollTop >= e.srcElement.scrollHeight - 2000 &&
            !updateInfo && page < lastPage
        ) {
            updateInfo = true;
            const currentList = firstData;
            try {
                const data = await fetchPage(page + 1);
                if (firstData !== currentList) return;
                page++;
                allData = allData.concat(acceptPage(data, page));
            } catch (error) {
                console.error(error);
            } finally {
                if (firstData === currentList) updateInfo = false;
            }
        }
    });
</script>

<MetaInfo subTitle="Главная" />

<div class="releases-type flex-row">
    <button
        class="releases-type-title flex-column"
        class:selected={args?.typeReleases == 0}
        onclick={() => setReleasesType(0)}>Последние</button
    >
    <button
        class="releases-type-title flex-column"
        class:selected={args?.typeReleases == 1}
        onclick={() => setReleasesType(1)}>Онгоинги</button
    >
    <button
        class="releases-type-title flex-column"
        class:selected={args?.typeReleases == 2}
        onclick={() => setReleasesType(2)}>Анонсы</button
    >
    <button
        class="releases-type-title flex-column"
        class:selected={args?.typeReleases == 3}
        onclick={() => setReleasesType(3)}>Завершенные</button
    >
    <button
        class="releases-type-title flex-column"
        class:selected={args?.typeReleases == 4}
        onclick={() => setReleasesType(4)}>Фильмы</button
    >
    <button
        class="random-home-btn"
        title="Случайное аниме по любимым жанрам"
        onclick={() => (showRandomModal = true)}
    >
        🎲 Случайное
    </button>
</div>
{#if showRandomModal}
    <RandomAnimeModal showed={showRandomModal} on:closeModal={() => (showRandomModal = false)} />
{/if}
<div class="releases-container flex-column">
    {#await firstData}
        <Preloader />
    {:then releases}
        {#each releases as Release (Release.id)}
            <AnimeRowItem anime={Release} />
        {/each}
        {#each allData as Release (Release.id)}
            <AnimeRowItem anime={Release} />
        {/each}
    {:catch}
        <div class="catalog-error" role="status">
            <p>Не удалось загрузить каталог</p>
            <BaseMainButton onClickCallback={() => (firstData = loadFirstPage())}>
                Повторить
            </BaseMainButton>
        </div>
    {/await}
</div>

<style>
    .catalog-error {
        margin: 2rem auto;
        text-align: center;
    }

    .releases-container {
        width: 100%;
        height: 100%;
    }

    .releases-type {
        width: 100%;
        height: 54px;
        justify-content: center;
        align-items: center;
        position: sticky;
        top: 0;
        background-color: var(--background-color);
        border-bottom: 1px solid var(--border-subtle, rgba(255, 255, 255, 0.07));
        z-index: 2;
    }

    .releases-type-title {
        margin-right: auto;
        height: 100%;
        padding-left: 20px;
        padding-right: 20px;
        display: flex;
        justify-content: center;
        align-items: center;
        color: var(--third-text-color);
        transition: color 0.18s ease, background-color 0.18s ease;
        font-weight: 500;
        font-size: 15px;
        letter-spacing: 0.01em;
        position: relative;
    }

    .releases-type-title:hover {
        cursor: pointer;
        color: var(--main-text-color);
        background-color: rgba(255, 255, 255, 0.04);
    }

    .releases-type-title:last-child {
        margin-right: 80px;
    }

    .releases-type-title:first-child {
        margin-left: 48px;
    }

    .random-home-btn {
        margin-right: 24px;
        padding: 8px 16px;
        border-radius: 999px;
        background: linear-gradient(135deg, rgba(255, 62, 112, 0.18), rgba(168, 85, 247, 0.16));
        border: 1px solid rgba(255, 62, 112, 0.34);
        color: var(--main-text-color);
        font-size: 13px;
        font-weight: 700;
        white-space: nowrap;
        flex-shrink: 0;
        transition: transform 0.16s ease, box-shadow 0.2s ease, background 0.2s ease;
    }

    .random-home-btn:hover {
        background: linear-gradient(135deg, #ff3e70, #cc2e56);
        color: #fff;
        border-color: transparent;
        transform: translateY(-1px);
        box-shadow: 0 6px 18px rgba(255, 62, 112, 0.38);
    }

    .selected {
        font-weight: 700;
        color: var(--main-text-color);
    }

    .selected:hover {
        background-color: transparent;
        cursor: default;
    }

    .selected::after {
        content: "";
        position: absolute;
        bottom: 0;
        left: 14px;
        right: 14px;
        height: 3px;
        border-radius: 3px 3px 0 0;
        background: var(--accent-color, #ff3e70);
        box-shadow: 0 0 12px rgba(255, 62, 112, 0.72);
        animation: line-grow 0.35s cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }

    @keyframes line-grow {
        0% {
            transform: scaleX(0);
            opacity: 0;
        }
        100% {
            transform: scaleX(1);
            opacity: 1;
        }
    }
</style>
