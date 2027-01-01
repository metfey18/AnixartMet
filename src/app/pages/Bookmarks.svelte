<script>
    import { onDestroy } from "svelte";
    import AnimeRowItem from "../components/elements/AnimeFullRowCard.svelte";
    import MetaInfo from "../components/gui/MetaInfo.svelte";
    import Preloader from "../components/gui/Preloader.svelte";
    import AuthPlaceholder from "./AuthPlaceholder.svelte";
    import DropdownButton from "../components/buttons/DropdownButton.svelte";
    import utils from "../utils";

    export let args;

    const HISTORY_TYPE = 6;
    const MAX_SEARCH_PAGES = 40;

    let page = 0;
    let total_count = 0;
    let items = [];
    let seenIds = new Set();
    let loadingFirst = true;
    let loadingMore = false;
    let loadingAllForSearch = false;
    let hasMore = false;
    let loadError = "";
    let searchQuery = "";
    let reqToken = 0;
    let destroyed = false;
    let modalScrollEl = null;

    function isHistoryType(type = args.typeBookmark) {
        return type == HISTORY_TYPE;
    }

    function getProfileId() {
        return args?.id ?? anixSession?.id ?? null;
    }

    function isCurrentProfileHistory() {
        const currentProfileId = anixSession?.id ?? null;
        const selectedProfileId = getProfileId();
        return !selectedProfileId || selectedProfileId == currentProfileId;
    }

    async function getHistoryData(pageToLoad = 0) {
        const profileId = getProfileId();

        if (isCurrentProfileHistory()) {
            if (!anixSession) return { content: [], total_count: 0 };
            const data = await anixApi.history.get(pageToLoad);
            if (data?.content) return data;
        }

        const { profile } = await anixApi.profile.get(profileId);
        const history = profile?.history ?? [];
        return {
            content: pageToLoad === 0 ? history : [],
            total_count: history.length,
        };
    }

    async function fetchPageData(pageToLoad) {
        if (!anixSession && !args?.id) {
            return { content: [], total_count: 0 };
        }
        if (isHistoryType()) {
            return getHistoryData(pageToLoad);
        }
        if (args.typeBookmark == 0 && !args?.id) {
            return anixApi.favorite.all(args.sort, 0, pageToLoad);
        }
        return args?.id != null
            ? anixApi.profileList.getByProfile(args.id, args.typeBookmark, pageToLoad, args.sort)
            : anixApi.profileList.get(args.typeBookmark, pageToLoad, args.sort);
    }

    function appendUnique(batch) {
        if (!Array.isArray(batch) || !batch.length) return 0;
        let added = 0;
        const next = items.slice();
        for (const rel of batch) {
            if (!rel?.id || seenIds.has(rel.id)) continue;
            seenIds.add(rel.id);
            next.push(rel);
            added++;
        }
        if (added > 0) items = next;
        return added;
    }

    function normalizeText(value) {
        return String(value || "")
            .toLowerCase()
            .replace(/ё/g, "е")
            .trim();
    }

    function matchesQuery(rel, qNorm, tokens) {
        if (!qNorm) return true;
        const haystack = normalizeText(
            [
                rel.title_ru,
                rel.title_original,
                rel.title_alt,
                rel.year,
                rel.studio,
                rel.genres,
                rel.author,
                rel.director,
            ]
                .filter(Boolean)
                .join(" ")
        );
        if (haystack.includes(qNorm)) return true;
        return tokens.length > 1 && tokens.every((t) => haystack.includes(t));
    }

    $: qNorm = normalizeText(searchQuery);
    $: qTokens = qNorm ? qNorm.split(/\s+/).filter(Boolean) : [];
    $: filteredItems = qNorm ? items.filter((rel) => matchesQuery(rel, qNorm, qTokens)) : items;

    async function loadInitial() {
        const myToken = ++reqToken;
        page = 0;
        items = [];
        seenIds = new Set();
        total_count = 0;
        hasMore = false;
        loadError = "";
        loadingFirst = true;
        loadingMore = false;
        loadingAllForSearch = false;

        try {
            const data = await fetchPageData(0);
            if (destroyed || myToken !== reqToken) return;
            const batch = Array.isArray(data?.content) ? data.content : [];
            appendUnique(batch);
            total_count = Number.isFinite(data?.total_count) ? data.total_count : batch.length;
            hasMore = batch.length > 0 && (items.length < total_count || (data?.total_count == null && batch.length >= 25));
        } catch {
            if (destroyed || myToken !== reqToken) return;
            loadError = "Не удалось загрузить список";
        } finally {
            if (!destroyed && myToken === reqToken) {
                loadingFirst = false;
                if (qNorm && hasMore) {
                    loadRemainingForSearch(myToken);
                }
            }
        }
    }

    async function loadNextPage() {
        if (loadingFirst || loadingMore || loadingAllForSearch || !hasMore) return;
        const myToken = reqToken;
        loadingMore = true;
        try {
            const nextPage = page + 1;
            const data = await fetchPageData(nextPage);
            if (destroyed || myToken !== reqToken) return;
            const batch = Array.isArray(data?.content) ? data.content : [];
            const added = appendUnique(batch);
            page = nextPage;
            if (Number.isFinite(data?.total_count)) total_count = data.total_count;
            hasMore = added > 0 && batch.length > 0 && (items.length < total_count || (data?.total_count == null && batch.length >= 25));
        } catch {
            // ignore transient scroll fetch error
        } finally {
            if (!destroyed && myToken === reqToken) {
                loadingMore = false;
            }
        }
    }

    async function loadRemainingForSearch(myToken = reqToken) {
        if (loadingFirst || loadingAllForSearch || !hasMore) return;
        loadingAllForSearch = true;
        try {
            while (!destroyed && myToken === reqToken && normalizeText(searchQuery) && hasMore && page < MAX_SEARCH_PAGES) {
                if (loadingMore) {
                    await new Promise((r) => setTimeout(r, 80));
                    continue;
                }
                const nextPage = page + 1;
                const data = await fetchPageData(nextPage);
                if (destroyed || myToken !== reqToken) return;
                const batch = Array.isArray(data?.content) ? data.content : [];
                const added = appendUnique(batch);
                page = nextPage;
                if (Number.isFinite(data?.total_count)) total_count = data.total_count;
                hasMore = added > 0 && batch.length > 0 && (items.length < total_count || (data?.total_count == null && batch.length >= 25));
                if (hasMore) {
                    await new Promise((r) => setTimeout(r, 60));
                }
            }
        } catch {
            // keep already loaded results visible
        } finally {
            if (!destroyed && myToken === reqToken) {
                loadingAllForSearch = false;
            }
        }
    }

    function onSearchInput(e) {
        const val = e?.currentTarget?.value ?? searchQuery;
        searchQuery = val;
        if (normalizeText(val) && hasMore && !loadingFirst && !loadingAllForSearch) {
            loadRemainingForSearch(reqToken);
        }
    }

    function clearSearch() {
        searchQuery = "";
    }

    function setReleasesType(type) {
        if (args.typeBookmark === type) return;
        const viewport = document.getElementById("viewport");
        args.typeBookmark = type;
        if (viewport) viewport.scrollTop = 0;
        if (modalScrollEl) modalScrollEl.scrollTop = 0;
        loadInitial();
    }

    const scrollEvent = (e) => {
        if (qNorm) return;
        const el = e.currentTarget || e.srcElement;
        if (!el) return;
        if (el.scrollTop >= el.scrollHeight - 2000 && !loadingMore && hasMore) {
            loadNextPage();
        }
    };

    if (args?.isModal) {
        waitForElm(".releases-container.modal-content").then((elem) => {
            if (destroyed || !elem) return;
            modalScrollEl = elem;
            elem.addEventListener("scroll", scrollEvent);
        });
    } else {
        setViewportScrollEvent(scrollEvent);
    }

    loadInitial();

    onDestroy(() => {
        destroyed = true;
        reqToken++;
        if (modalScrollEl) {
            modalScrollEl.removeEventListener("scroll", scrollEvent);
        }
    });
</script>

<MetaInfo subTitle="Закладки" />

{#if !anixSession && !args?.isModal}
    <AuthPlaceholder />
{:else}
    <div
        class="releases-type flex-row"
        tabindex="-1"
        class:modal-title={args?.isModal}
    >
        {#if !args?.isModal}
            <button
                class="releases-type-title flex-column"
                class:selected={args.typeBookmark == 0}
                onclick={() => setReleasesType(0)}
            >
                Избранное
            </button>
        {/if}
        <button
            class="releases-type-title flex-column"
            class:selected={args.typeBookmark == HISTORY_TYPE}
            onclick={() => setReleasesType(HISTORY_TYPE)}
        >
            История
        </button>
        <button
            class="releases-type-title flex-column"
            class:selected={args.typeBookmark == 1}
            onclick={() => setReleasesType(1)}
        >
            Смотрю
        </button>
        <button
            class="releases-type-title flex-column"
            class:selected={args.typeBookmark == 2}
            onclick={() => setReleasesType(2)}
        >
            В планах
        </button>
        <button
            class="releases-type-title flex-column"
            class:selected={args.typeBookmark == 3}
            onclick={() => setReleasesType(3)}
        >
            Просмотрено
        </button>
        <button
            class="releases-type-title flex-column"
            class:selected={args.typeBookmark == 4}
            onclick={() => setReleasesType(4)}
        >
            Отложено
        </button>
        <button
            class="releases-type-title flex-column"
            class:selected={args.typeBookmark == 5}
            onclick={() => setReleasesType(5)}
        >
            Брошено
        </button>
    </div>
    <div
        tabindex="-1"
        class="releases-container flex-column"
        class:modal-content={args?.isModal}
        id:modal-bookmark={args?.isModal}
    >
        <div class="flex-row releases-title">
            <div class="releases-meta flex-row">
                <span class="releases-count">
                    {#if qNorm}
                        Найдено {filteredItems.length} из {total_count || items.length}
                    {:else}
                        Всего {total_count || items.length}
                    {/if}
                </span>
                {#if loadingAllForSearch}
                    <span class="search-loading-pill">Догружаю {items.length}/{total_count || "?"}...</span>
                {/if}
            </div>

            <div class="releases-controls flex-row">
                <div class="bookmark-search-wrap">
                    <input
                        type="text"
                        class="bookmark-search-input"
                        bind:value={searchQuery}
                        oninput={onSearchInput}
                        onkeydown={(e) => {
                            if (e.key === "Escape") clearSearch();
                        }}
                        placeholder="Поиск по списку (название, год, студия)..."
                        aria-label="Поиск по списку"
                    />
                    {#if searchQuery}
                        <button
                            type="button"
                            class="bookmark-search-clear"
                            title="Очистить поиск"
                            onclick={clearSearch}
                        >
                            ×
                        </button>
                    {/if}
                </div>

                {#if !isHistoryType()}
                    <DropdownButton
                        values={utils.bookmarkSortValues}
                        value={args.sort}
                        width={260}
                        onChange={(e, v) => {
                            args.sort = v;
                            loadInitial();
                        }}
                    />
                {/if}
            </div>
        </div>

        {#if loadingFirst}
            <Preloader />
        {:else if loadError}
            <div class="bookmarks-empty">{loadError}</div>
        {:else if filteredItems.length === 0}
            <div class="bookmarks-empty">
                {#if qNorm}
                    {loadingAllForSearch
                        ? `Ищу «${searchQuery.trim()}»...`
                        : `По запросу «${searchQuery.trim()}» ничего не найдено`}
                {:else}
                    В этом разделе пока пусто
                {/if}
            </div>
        {:else}
            {#each filteredItems as Release (Release.id)}
                <AnimeRowItem anime={Release} inModal={args?.isModal} />
            {/each}
            {#if loadingMore}
                <div class="bookmarks-more">Загружаю ещё...</div>
            {/if}
        {/if}
    </div>
{/if}

<style>
    .releases-container {
        width: 100%;
        height: 100%;
    }

    .releases-title {
        margin-top: var(--margin-title, 16px);
        margin-left: 23px;
        margin-right: 23px;
        margin-bottom: 10px;
        justify-content: space-between;
        align-items: center;
        gap: calc(14px * (0.75 + 0.25 * var(--release-scale, 1)));
        flex-wrap: wrap;
    }

    .releases-meta {
        align-items: center;
        gap: 10px;
    }

    .releases-count {
        font-size: calc(14px * (0.75 + 0.25 * var(--release-scale, 1)));
        font-weight: 600;
        color: var(--main-text-color);
        white-space: nowrap;
    }

    .search-loading-pill {
        padding: 3px 9px;
        border-radius: 999px;
        font-size: calc(11.5px * (0.75 + 0.25 * var(--release-scale, 1)));
        color: var(--secondary-text-color);
        background: rgba(var(--accent-rgb), 0.14);
        border: 1px solid rgba(var(--accent-rgb), 0.28);
        white-space: nowrap;
    }

    .releases-controls {
        align-items: center;
        gap: 10px;
        flex: 1;
        justify-content: flex-end;
        min-width: 240px;
        flex-wrap: wrap;
    }

    .bookmark-search-wrap {
        position: relative;
        flex: 1;
        max-width: calc(340px * (0.75 + 0.25 * var(--release-scale, 1)));
        min-width: 200px;
    }

    .bookmark-search-input {
        width: 100%;
        height: calc(36px * (0.75 + 0.25 * var(--release-scale, 1)));
        padding: 0 32px 0 13px;
        border-radius: 10px;
        border: 1px solid var(--border-subtle, rgba(255, 255, 255, 0.1));
        background-color: var(--alt-background-color);
        color: var(--main-text-color);
        font-size: calc(13px * (0.75 + 0.25 * var(--release-scale, 1)));
        outline: none;
        box-sizing: border-box;
        transition: border-color 0.16s ease, box-shadow 0.16s ease;
    }

    .bookmark-search-input::placeholder {
        color: var(--third-text-color);
    }

    .bookmark-search-input:focus {
        border-color: rgba(var(--accent-rgb), 0.72);
        box-shadow: 0 0 0 2px rgba(var(--accent-rgb), 0.16);
    }

    .bookmark-search-clear {
        position: absolute;
        right: 6px;
        top: 50%;
        transform: translateY(-50%);
        width: 22px;
        height: 22px;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 16px;
        line-height: 1;
        color: var(--secondary-text-color);
        background: rgba(255, 255, 255, 0.06);
    }

    .bookmark-search-clear:hover {
        color: var(--main-text-color);
        background: rgba(255, 255, 255, 0.14);
    }

    .bookmarks-empty,
    .bookmarks-more {
        padding: 36px 24px;
        text-align: center;
        color: var(--secondary-text-color);
        font-size: 14px;
    }

    .releases-container.modal-content {
        width: 100% !important;
        height: 94.3% !important;
        margin-top: 0 !important;
    }

    .releases-type.modal-title {
        padding: 0 !important;
        margin: 0 !important;
        flex-direction: row !important;
    }

    .releases-type {
        width: 100%;
        height: calc(54px * (0.75 + 0.25 * var(--release-scale, 1)));
        justify-content: space-evenly;
        align-items: center;
        position: sticky;
        top: 0;
        padding: 0 12px;
        box-sizing: border-box;
        gap: 2px;
        overflow-x: auto;
        overflow-y: hidden;
        scrollbar-width: none;
        background-color: var(--background-color);
        border-bottom: 1px solid var(--border-subtle, rgba(255, 255, 255, 0.07));
        z-index: 2;
    }

    .releases-type::-webkit-scrollbar {
        display: none;
    }

    .releases-type-title {
        flex-shrink: 0;
        height: 100%;
        padding-left: calc(18px * (0.75 + 0.25 * var(--release-scale, 1)));
        padding-right: calc(18px * (0.75 + 0.25 * var(--release-scale, 1)));
        font-size: calc(15px * (0.75 + 0.25 * var(--release-scale, 1))) !important;
        display: flex;
        justify-content: center;
        align-items: center;
        white-space: nowrap;
        color: var(--third-text-color);
        transition: color 0.18s ease, background-color 0.18s ease;
        font-weight: 500;
        position: relative;
    }

    .releases-type-title:hover {
        cursor: pointer;
        color: var(--main-text-color);
        background-color: rgba(255, 255, 255, 0.04);
    }

    .releases-type-title:last-child {
        margin-right: 0;
    }

    .releases-type-title:first-child {
        margin-left: 0;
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
        background: var(--accent-color, var(--accent-color));
        box-shadow: 0 0 12px rgba(var(--accent-rgb), 0.72);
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
