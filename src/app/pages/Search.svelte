<script>
    import { onMount, onDestroy } from "svelte";
    import AnimeFullRowCard from "../components/elements/AnimeFullRowCard.svelte";
    import CollectionFullRowCard from "../components/elements/CollectionFullRowCard.svelte";
    import FriendItemRow from "../components/elements/FriendItemRow.svelte";
    import Preloader from "../components/gui/Preloader.svelte";
    import BaseModal from "../components/modal/BaseModal.svelte";
    import RelatedModal from "../components/search/RelatedModal.svelte";
    import RandomAnimeModal from "../components/discover/RandomAnimeModal.svelte";
    import MetaInfo from "../components/gui/MetaInfo.svelte";
    import utils from "../utils";

    export let args;

    const HISTORY_KEY = "searchHistory";

    let searchMode = ["releases", "collections", "profiles"].includes(args?.searchMode) ? args.searchMode : "releases";
    let searchBy = [0, 1, 2, 3].includes(args?.searchBy) ? args.searchBy : 0; // 0: title, 1: studio, 2: director, 3: author
    let page = 0;
    let loading = false;
    let loadingMore = false;
    let hasMore = false;
    let errorMsg = "";
    let results = [];
    let related = null;
    let timeout = null;
    let relatedModalSubTitle = null;
    let relatedModalShowed = false;
    let showRandomModal = false;
    let searchBoxElement = null;
    let requestCounter = 0;
    let searchHistory = readHistory();

    function readHistory() {
        try {
            const raw = localStorage.getItem(HISTORY_KEY);
            const arr = raw ? JSON.parse(raw) : [];
            return Array.isArray(arr) ? arr.slice(0, 8) : [];
        } catch {
            return [];
        }
    }

    function pushHistory(q) {
        const clean = q.trim();
        if (!clean) return;
        const next = [clean, ...searchHistory.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 8);
        searchHistory = next;
        try {
            localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
        } catch {}
    }

    function removeHistoryItem(q) {
        searchHistory = searchHistory.filter((x) => x !== q);
        try {
            localStorage.setItem(HISTORY_KEY, JSON.stringify(searchHistory));
        } catch {}
    }

    async function executeSearch(reset = true) {
        const q = (args?.query || "").trim();
        if (!q) {
            results = [];
            related = null;
            hasMore = false;
            errorMsg = "";
            return;
        }

        const reqId = ++requestCounter;
        if (reset) {
            page = 0;
            loading = true;
            errorMsg = "";
            pushHistory(q);
        } else {
            loadingMore = true;
        }

        try {
            let res;
            if (searchMode === "releases") {
                res = await anixApi.search.releases({ query: q, searchBy }, page);
                if (reqId !== requestCounter) return;
                if (res?.code !== 0) throw new Error("Anixart search failed");
                const items = res.releases ?? res.content ?? [];
                if (reset) {
                    related = res.related ?? null;
                    results = items;
                } else {
                    const seen = new Set(results.map((r) => r.id));
                    results = [...results, ...items.filter((r) => !seen.has(r.id))];
                }
                hasMore = Number.isInteger(res.total_page_count)
                    ? page + 1 < res.total_page_count
                    : items.length >= 25;
            } else if (searchMode === "collections") {
                res = await anixApi.search.collections({ query: q }, page);
                if (reqId !== requestCounter) return;
                if (res?.code !== 0) throw new Error("Anixart collection search failed");
                const items = res.content ?? [];
                results = reset ? items : [...results, ...items];
                related = null;
                hasMore = Number.isInteger(res.total_page_count)
                    ? page + 1 < res.total_page_count
                    : items.length >= 25;
            } else {
                res = await anixApi.search.profiles({ query: q }, page);
                if (reqId !== requestCounter) return;
                if (res?.code !== 0) throw new Error("Anixart profile search failed");
                const items = res.content ?? [];
                results = reset ? items : [...results, ...items];
                related = null;
                hasMore = Number.isInteger(res.total_page_count)
                    ? page + 1 < res.total_page_count
                    : items.length >= 25;
            }
        } catch {
            if (reqId !== requestCounter) return;
            errorMsg = "Не удалось выполнить поиск";
        } finally {
            if (reqId === requestCounter) {
                loading = false;
                loadingMore = false;
            }
        }
    }

    function loadMore() {
        if (loading || loadingMore || !hasMore) return;
        page += 1;
        executeSearch(false);
    }

    function inputEvent(e) {
        args.query = e.currentTarget.value;
        clearTimeout(timeout);
        if (!args.query.trim()) {
            results = [];
            related = null;
            hasMore = false;
            return;
        }
        timeout = setTimeout(() => executeSearch(true), 450);
    }

    function handleKeyDown(e) {
        if (e.key === "Enter") {
            clearTimeout(timeout);
            executeSearch(true);
        }
    }

    function setMode(nextMode) {
        if (searchMode === nextMode) return;
        searchMode = nextMode;
        if ((args?.query || "").trim()) executeSearch(true);
    }

    function setSearchBy(nextBy) {
        if (searchBy === nextBy) return;
        searchBy = nextBy;
        if ((args?.query || "").trim()) executeSearch(true);
    }

    setViewportScrollEvent((e) => {
        if (
            e.srcElement.scrollTop >= e.srcElement.scrollHeight - 1600 &&
            !loading &&
            !loadingMore &&
            hasMore
        ) {
            loadMore();
        }
    });

    onMount(() => {
        if (args?.focusInput || !args?.query) {
            setTimeout(() => searchBoxElement?.focus(), 60);
        }
        if ((args?.query || "").trim()) {
            executeSearch(true);
        }
    });

    onDestroy(() => {
        clearTimeout(timeout);
        requestCounter++;
    });
</script>

<MetaInfo subTitle={relatedModalSubTitle ? `${relatedModalSubTitle} | ${args.query || "Поиск"}` : (args.query || "Поиск")} />

<div class="search-top flex-column">
    <div class="search-row flex-row">
        <div class="search-box flex-row">
            <input
                bind:this={searchBoxElement}
                class="search-box-text"
                oninput={inputEvent}
                onkeydown={handleKeyDown}
                type="text"
                placeholder="Поиск аниме, студий, коллекций, профилей... (Ctrl+K)"
                value={args.query || ""}
            />
            {#if args.query}
                <button
                    type="button"
                    class="search-clear"
                    title="Очистить"
                    onclick={() => {
                        args.query = "";
                        results = [];
                        related = null;
                        hasMore = false;
                        searchBoxElement?.focus();
                    }}
                >
                    ✕
                </button>
            {/if}
        </div>
        <button
            type="button"
            class="search-go-btn"
            onclick={() => {
                clearTimeout(timeout);
                executeSearch(true);
            }}
        >
            Найти
        </button>
        <button
            type="button"
            class="search-rnd-btn"
            title="Случайное аниме по моим жанрам"
            onclick={() => (showRandomModal = true)}
        >
            🎲 Случайное
        </button>
    </div>

    <div class="search-filters flex-row">
        <button class="s-pill" class:s-pill-active={searchMode === "releases"} onclick={() => setMode("releases")}>Аниме</button>
        <button class="s-pill" class:s-pill-active={searchMode === "collections"} onclick={() => setMode("collections")}>Коллекции</button>
        <button class="s-pill" class:s-pill-active={searchMode === "profiles"} onclick={() => setMode("profiles")}>Профили</button>

        {#if searchMode === "releases"}
            <span class="s-sep"></span>
            <button class="s-sub" class:s-sub-active={searchBy === 0} onclick={() => setSearchBy(0)}>По названию</button>
            <button class="s-sub" class:s-sub-active={searchBy === 1} onclick={() => setSearchBy(1)}>По студии</button>
            <button class="s-sub" class:s-sub-active={searchBy === 2} onclick={() => setSearchBy(2)}>По режиссёру</button>
            <button class="s-sub" class:s-sub-active={searchBy === 3} onclick={() => setSearchBy(3)}>По автору</button>
        {/if}
    </div>

    {#if !args.query && searchHistory.length > 0}
        <div class="search-history flex-row">
            <span class="s-hist-label">Недавние:</span>
            {#each searchHistory as item}
                <div class="s-hist-chip flex-row">
                    <button
                        type="button"
                        class="s-hist-text"
                        onclick={() => {
                            args.query = item;
                            executeSearch(true);
                        }}
                    >
                        {item}
                    </button>
                    <button type="button" class="s-hist-del" onclick={() => removeHistoryItem(item)}>×</button>
                </div>
            {/each}
        </div>
    {/if}
</div>

<div class="result-content flex-column">
    {#if loading}
        <Preloader />
    {:else if errorMsg}
        <p class="title" role="status">{errorMsg}</p>
    {:else if !(args?.query || "").trim()}
        <p class="empty-hint">Начни вводить название или нажми «🎲 Случайное», чтобы подобрать аниме по твоим любимым жанрам.</p>
    {:else}
        <span class="title">Результаты поиска ({results.length}{hasMore ? "+" : ""})</span>
        {#if related && searchMode === "releases"}
            <button onclick={() => (relatedModalShowed = true)}>
                <div class="related-release flex-row">
                    <div class="release-images flex-row">
                        {#each { length: 3 } as _, i}
                            <img
                                src={related.images[i] ?? "./assets/images/no_image.jpg"}
                                width="180px"
                                height="240px"
                                alt="Release"
                            />
                        {/each}
                    </div>
                    <div class="flex-column related-info">
                        <span class="related-title">{related.name_ru}</span>
                        <span class="related-count">
                            {related.release_count}
                            {utils.getNumericWord(related.release_count, ["релиз в", "релиза во", "релизов в"])} франшизе
                        </span>
                        <span class="related-description">{related.description}</span>
                    </div>
                </div>
            </button>

            <BaseModal
                modalComponent={RelatedModal}
                modalArgs={related}
                showed={relatedModalShowed}
                modalSize={{ width: "80%", height: "90%" }}
                bind:modalTitle={relatedModalSubTitle}
                on:closeModal={() => (relatedModalShowed = false)}
            />
        {/if}

        {#if results.length === 0}
            <p class="empty-hint">Ничего не найдено.</p>
        {:else if searchMode === "releases"}
            {#each results as r (r.id)}
                <AnimeFullRowCard anime={r} />
            {/each}
        {:else if searchMode === "collections"}
            {#each results as c (c.id)}
                <CollectionFullRowCard collection={c} />
            {/each}
        {:else}
            {#each results as p (p.id)}
                <FriendItemRow profile={p} />
            {/each}
        {/if}

        {#if hasMore}
            <button class="load-more-btn" disabled={loadingMore} onclick={loadMore}>
                {loadingMore ? "Загрузка..." : "Загрузить ещё"}
            </button>
        {/if}
    {/if}
</div>

{#if showRandomModal}
    <RandomAnimeModal showed={showRandomModal} on:closeModal={() => (showRandomModal = false)} />
{/if}

<style>
    .search-top {
        position: sticky;
        top: 0;
        z-index: 20;
        background: var(--background-color);
        padding: 12px 24px 10px;
        gap: 10px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.05);
    }

    .search-row {
        gap: 10px;
        align-items: center;
    }

    .search-box {
        flex: 1;
        border-radius: 30px;
        padding: 0 14px;
        border: 1px solid var(--secondary-text-color);
        background-color: var(--alt-background-color);
        align-items: center;
        gap: 8px;
    }

    .search-box-text {
        height: 38px;
        width: 100%;
        background-color: transparent;
        border: none;
        outline: none;
        color: var(--main-text-color);
        font-size: 14px;
    }

    .search-clear {
        color: var(--third-text-color);
        font-size: 14px;
        padding: 4px;
    }

    .search-go-btn,
    .search-rnd-btn {
        height: 38px;
        padding: 0 16px;
        border-radius: 30px;
        font-weight: 700;
        font-size: 13px;
        white-space: nowrap;
    }

    .search-go-btn {
        background: var(--slider-button-active-color, #cc2e56);
        color: #fff;
    }

    .search-rnd-btn {
        background: var(--alt-background-color);
        color: var(--main-text-color);
        border: 1px solid var(--alt-gray-background-color, #2c2828);
    }

    .search-filters {
        gap: 8px;
        align-items: center;
        flex-wrap: wrap;
    }

    .s-pill {
        padding: 5px 12px;
        border-radius: 99px;
        background: var(--alt-background-color);
        color: var(--secondary-text-color);
        font-size: 12.5px;
        font-weight: 600;
    }

    .s-pill-active {
        background: var(--slider-button-active-color, #cc2e56);
        color: #fff;
    }

    .s-sep {
        width: 1px;
        height: 18px;
        background: var(--alt-gray-background-color, #2c2828);
        margin: 0 4px;
    }

    .s-sub {
        padding: 4px 10px;
        border-radius: 8px;
        color: var(--third-text-color);
        font-size: 12px;
        font-weight: 600;
    }

    .s-sub-active {
        background: var(--select-button-color);
        color: var(--main-text-color);
    }

    .search-history {
        gap: 6px;
        flex-wrap: wrap;
        align-items: center;
    }

    .s-hist-label {
        font-size: 12px;
        color: var(--third-text-color);
    }

    .s-hist-chip {
        align-items: center;
        background: var(--alt-background-color);
        border-radius: 99px;
        padding: 2px 8px 2px 10px;
        gap: 4px;
    }

    .s-hist-text {
        font-size: 12px;
        color: var(--secondary-text-color);
        padding: 1px 2px;
    }

    .s-hist-del {
        font-size: 13px;
        color: var(--third-text-color);
        padding: 0 2px;
    }

    .title {
        margin-left: 30px;
        margin-top: 12px;
        font-weight: 700;
        font-size: 18px;
    }

    .empty-hint {
        text-align: center;
        color: var(--third-text-color);
        margin: 48px 24px;
        font-size: 14px;
    }

    .load-more-btn {
        margin: 18px auto 32px;
        height: 40px;
        padding: 0 24px;
        border-radius: 10px;
        background: var(--alt-background-color);
        color: var(--main-text-color);
        font-weight: 700;
    }

    .related-title {
        font-size: 20px;
        font-weight: 700;
        margin-top: 15px;
    }

    .related-info {
        margin-right: 40px;
        z-index: -1;
        text-align: left;
        margin-top: 10px;
    }

    .release-images {
        justify-items: center;
        align-items: center;
        position: relative;
        width: 360px;
        height: 240px;
        min-width: 360px;
        min-height: 240px;
        margin-left: 40px;
        margin-right: 20px;
        z-index: -1;
    }

    .release-images img:first-child,
    .release-images img:last-child {
        height: 204px;
        width: 140px;
        position: relative;
        z-index: 0;
        border-radius: 15px;
    }

    .release-images img:last-child {
        left: 80px;
    }

    .release-images img {
        width: 180px;
        height: 240px;
        background-color: var(--alt-background-color);
        position: absolute;
        left: 80px;
        z-index: 1;
        border-radius: 15px;
        object-fit: cover;
        box-shadow: 6px 7px 13px 0px rgb(0 0 0 / 82%);
    }

    .related-release {
        position: relative;
        width: 100%;
        height: fit-content;
        margin-top: 20px;
        margin-bottom: 16px;
    }

    .related-description {
        margin-top: 10px;
        font-size: 14px;
    }

    .related-count {
        font-size: 14px;
        color: var(--secondary-text-color);
    }

    .result-content {
        height: auto;
        padding-bottom: 30px;
    }
</style>
