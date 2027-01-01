<script>
    import AnimeRowItem from "../components/elements/AnimeFullRowCard.svelte";
    import MetaInfo from "../components/gui/MetaInfo.svelte";
    import Preloader from "../components/gui/Preloader.svelte";
    import BaseMainButton from "../components/buttons/BaseMainButton.svelte";
    import RandomAnimeModal from "../components/discover/RandomAnimeModal.svelte";
    import MyTabModal from "../components/home/MyTabModal.svelte";
    import { onMount, onDestroy, tick } from "svelte";

    const MY_TAB_KEY = "home_my_tab_v1";

    // Exact mobile Anixart tab order (excluding "Дунхуа" per user request)
    const HOME_TABS = [
        { id: 6, label: "Моя вкладка" },
        { id: 7, label: "Аниме" },
        { id: 0, label: "Последнее" },
        { id: 1, label: "Онгоинги" },
        { id: 2, label: "Анонсы" },
        { id: 3, label: "Завершенные" },
        { id: 4, label: "Фильмы" },
        { id: 5, label: "OVA" },
    ];

    function loadMyTabConfig() {
        try {
            const raw = localStorage.getItem(MY_TAB_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed === "object") return parsed;
            }
        } catch {}
        return {
            sort: 0,
            status_id: null,
            category_id: null,
            country: null,
            start_year: null,
            end_year: null,
            genres: [],
            genres_mode: 1,
        };
    }

    let myTabConfig = loadMyTabConfig();
    let showRandomModal = false;
    let showMyTabModal = false;
    let tabsScroller = null;
    let canScrollLeft = false;
    let canScrollRight = false;
    let isDragging = false;
    let dragMoved = false;
    let dragStartX = 0;
    let dragStartScroll = 0;

    function buildMyTabFilter(cfg) {
        const req = {
            sort: Number.isInteger(Number(cfg?.sort)) ? Number(cfg.sort) : 0,
            status_id: cfg?.status_id ?? null,
            category_id: cfg?.category_id ?? null,
        };
        if (cfg?.country) req.country = cfg.country;
        if (cfg?.start_year != null) req.start_year = Number(cfg.start_year);
        if (cfg?.end_year != null) req.end_year = Number(cfg.end_year);
        if (Array.isArray(cfg?.genres) && cfg.genres.length > 0) {
            req.genres = cfg.genres;
            const mode = Number(cfg.genres_mode ?? 1);
            if (mode === 2) {
                req.genres_mode = 2;
                req.is_genres_exclude_mode_enabled = true;
            } else {
                req.genres_mode = mode === 0 ? 0 : 1;
            }
        }
        return req;
    }

    function buildFilterArgs(type) {
        switch (Number(type)) {
            case 6: // Моя вкладка
                return buildMyTabFilter(myTabConfig);
            case 7: // Аниме (только Япония, без дунхуа)
                return { sort: 0, status_id: null, category_id: null, country: "Япония" };
            case 1: // Онгоинги
                return { sort: 0, status_id: 2, category_id: null };
            case 2: // Анонсы
                return { sort: 0, status_id: 3, category_id: null };
            case 3: // Завершенные
                return { sort: 0, status_id: 1, category_id: null };
            case 4: // Фильмы
                return { sort: 0, status_id: null, category_id: 2 };
            case 5: // OVA
                return { sort: 0, status_id: null, category_id: 3 };
            default: // Последнее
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

    function reloadCurrentTab(type) {
        const viewport = document.getElementById("viewport");
        if (args) args.typeReleases = type;
        page = 0;
        lastPage = 0;
        allData = [];
        updateInfo = false;
        releaseIds.clear();
        filterArgs = buildFilterArgs(type);
        firstData = loadFirstPage();
        if (viewport) viewport.scrollTop = 0;
    }

    function setReleasesType(type) {
        if (dragMoved) {
            dragMoved = false;
            return;
        }
        if ((args?.typeReleases ?? 0) === type) return;
        reloadCurrentTab(type);
        scrollActiveTabIntoView(type);
    }

    function handleSaveMyTab(e) {
        myTabConfig = e.detail;
        try {
            localStorage.setItem(MY_TAB_KEY, JSON.stringify(myTabConfig));
        } catch {}
        showMyTabModal = false;
        reloadCurrentTab(6);
        scrollActiveTabIntoView(6);
    }

    function updateScrollHints() {
        if (!tabsScroller) return;
        canScrollLeft = tabsScroller.scrollLeft > 4;
        canScrollRight = tabsScroller.scrollLeft + tabsScroller.clientWidth < tabsScroller.scrollWidth - 4;
    }

    function scrollTabsBy(dx) {
        if (!tabsScroller) return;
        tabsScroller.scrollBy({ left: dx, behavior: "smooth" });
    }

    function scrollActiveTabIntoView(type) {
        tick().then(() => {
            if (!tabsScroller) return;
            const btn = tabsScroller.querySelector(`[data-tab-id="${type}"]`);
            if (!btn) return;
            const sRect = tabsScroller.getBoundingClientRect();
            const bRect = btn.getBoundingClientRect();
            const delta = (bRect.left + bRect.width / 2) - (sRect.left + sRect.width / 2);
            const maxScroll = Math.max(0, tabsScroller.scrollWidth - tabsScroller.clientWidth);
            const nextLeft = Math.max(0, Math.min(maxScroll, tabsScroller.scrollLeft + delta));
            tabsScroller.scrollTo({ left: nextLeft, behavior: "smooth" });
            setTimeout(updateScrollHints, 280);
        });
    }

    function handleTabsWheel(e) {
        if (!tabsScroller) return;
        const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        if (delta === 0) return;
        if (tabsScroller.scrollWidth > tabsScroller.clientWidth) {
            e.preventDefault();
            tabsScroller.scrollLeft += delta;
            updateScrollHints();
        }
    }

    function onTabsPointerDown(e) {
        if (e.button !== 0 || !tabsScroller) return;
        isDragging = true;
        dragMoved = false;
        dragStartX = e.clientX;
        dragStartScroll = tabsScroller.scrollLeft;
    }

    function onTabsPointerMove(e) {
        if (!isDragging || !tabsScroller) return;
        const dx = e.clientX - dragStartX;
        if (Math.abs(dx) > 5) dragMoved = true;
        if (dragMoved) {
            tabsScroller.scrollLeft = dragStartScroll - dx;
            updateScrollHints();
        }
    }

    function onTabsPointerUp() {
        isDragging = false;
        if (dragMoved) {
            setTimeout(() => (dragMoved = false), 40);
        }
    }

    onMount(() => {
        updateScrollHints();
        scrollActiveTabIntoView(args?.typeReleases ?? 0);
        window.addEventListener("resize", updateScrollHints);
        window.addEventListener("pointerup", onTabsPointerUp);
    });

    onDestroy(() => {
        window.removeEventListener("resize", updateScrollHints);
        window.removeEventListener("pointerup", onTabsPointerUp);
    });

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
    <div class="tabs-capsule flex-row">
        <button
            type="button"
            class="tabs-config-btn"
            title="Настроить «Мою вкладку»"
            aria-label="Настроить «Мою вкладку»"
            onclick={() => (showMyTabModal = true)}
        >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
                <path d="M4 7H9M13 7H20M4 17H11M15 17H20" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
                <circle cx="11" cy="7" r="2.2" stroke="currentColor" stroke-width="1.9" />
                <circle cx="13" cy="17" r="2.2" stroke="currentColor" stroke-width="1.9" />
            </svg>
        </button>

        {#if canScrollLeft}
            <button
                type="button"
                class="tabs-arrow"
                aria-label="Прокрутить вкладки влево"
                onclick={() => scrollTabsBy(-220)}
            >‹</button>
        {/if}

        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
            class="tabs-scroller flex-row"
            class:dragging={isDragging && dragMoved}
            bind:this={tabsScroller}
            onscroll={updateScrollHints}
            onwheel={handleTabsWheel}
            onpointerdown={onTabsPointerDown}
            onpointermove={onTabsPointerMove}
        >
            {#each HOME_TABS as tab (tab.id)}
                <button
                    type="button"
                    data-tab-id={tab.id}
                    class="releases-type-title"
                    class:selected={(args?.typeReleases ?? 0) == tab.id}
                    onclick={() => setReleasesType(tab.id)}
                >
                    {tab.label}
                </button>
            {/each}
        </div>

        {#if canScrollRight}
            <button
                type="button"
                class="tabs-arrow"
                aria-label="Прокрутить вкладки вправо"
                onclick={() => scrollTabsBy(220)}
            >›</button>
        {/if}
    </div>

    <button
        type="button"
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

{#if showMyTabModal}
    <MyTabModal
        showed={showMyTabModal}
        config={myTabConfig}
        on:save={handleSaveMyTab}
        on:closeModal={() => (showMyTabModal = false)}
    />
{/if}

<div class="releases-container flex-column">
    {#await firstData}
        <Preloader />
    {:then releases}
        {#if releases.length === 0 && allData.length === 0}
            <div class="catalog-error" role="status">
                <p>По выбранным фильтрам ничего не найдено</p>
                {#if (args?.typeReleases ?? 0) == 6}
                    <BaseMainButton onClickCallback={() => (showMyTabModal = true)}>
                        Настроить «Мою вкладку»
                    </BaseMainButton>
                {/if}
            </div>
        {:else}
            {#each releases as Release (Release.id)}
                <AnimeRowItem anime={Release} />
            {/each}
            {#each allData as Release (Release.id)}
                <AnimeRowItem anime={Release} />
            {/each}
        {/if}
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
        margin: 3rem auto;
        text-align: center;
        color: var(--secondary-text-color);
    }

    .releases-container {
        width: 100%;
        height: 100%;
    }

    .releases-type {
        width: 100%;
        padding: 10px 22px;
        box-sizing: border-box;
        gap: 12px;
        align-items: center;
        justify-content: space-between;
        position: sticky;
        top: 0;
        background-color: color-mix(in srgb, var(--background-color) 88%, transparent);
        backdrop-filter: blur(14px);
        border-bottom: 1px solid var(--border-subtle, rgba(255, 255, 255, 0.06));
        z-index: 3;
    }

    /* Mobile Anixart-style rounded capsule bar */
    .tabs-capsule {
        flex: 1 1 0;
        min-width: 0;
        align-items: center;
        gap: 4px;
        padding: 4px 6px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.045);
        border: 1px solid rgba(255, 255, 255, 0.09);
        overflow: hidden;
    }

    .tabs-config-btn {
        width: calc(34px * (0.75 + 0.25 * var(--release-scale, 1)));
        height: calc(34px * (0.75 + 0.25 * var(--release-scale, 1)));
        border-radius: 50%;
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--secondary-text-color);
        background: rgba(255, 255, 255, 0.05);
        transition: background 0.16s ease, color 0.16s ease;
    }

    .tabs-config-btn:hover {
        background: rgba(var(--accent-rgb), 0.2);
        color: #fff;
    }

    .tabs-arrow {
        width: 26px;
        height: 30px;
        border-radius: 99px;
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--secondary-text-color);
        font-size: 18px;
        font-weight: 600;
        line-height: 1;
        background: rgba(255, 255, 255, 0.06);
        transition: background 0.15s ease, color 0.15s ease;
    }

    .tabs-arrow:hover {
        background: rgba(255, 255, 255, 0.14);
        color: #fff;
    }

    .tabs-scroller {
        flex: 1 1 0;
        min-width: 0;
        align-items: center;
        gap: 4px;
        overflow-x: auto;
        overflow-y: hidden;
        scrollbar-width: none;
        user-select: none;
        padding: 1px 2px;
    }

    .tabs-scroller::-webkit-scrollbar {
        display: none;
    }

    .tabs-scroller.dragging {
        cursor: grabbing;
    }

    .releases-type-title {
        flex-shrink: 0;
        height: calc(34px * (0.75 + 0.25 * var(--release-scale, 1)));
        padding: 0 calc(16px * (0.75 + 0.25 * var(--release-scale, 1)));
        border-radius: 999px;
        display: inline-flex;
        justify-content: center;
        align-items: center;
        color: var(--secondary-text-color);
        font-weight: 600;
        font-size: calc(13.5px * (0.75 + 0.25 * var(--release-scale, 1)));
        white-space: nowrap;
        letter-spacing: 0.01em;
        transition: color 0.16s ease, background-color 0.16s ease, box-shadow 0.16s ease;
    }

    .releases-type-title:hover {
        cursor: pointer;
        color: var(--main-text-color);
        background-color: rgba(255, 255, 255, 0.07);
    }

    .selected {
        font-weight: 700;
        color: #fff;
        background: linear-gradient(135deg, rgba(var(--accent-rgb), 0.85), rgba(var(--accent-deep-rgb), 0.85));
        box-shadow: 0 3px 12px rgba(var(--accent-rgb), 0.34);
    }

    .selected:hover {
        background: linear-gradient(135deg, rgba(var(--accent-rgb), 0.92), rgba(var(--accent-deep-rgb), 0.92));
        cursor: default;
    }

    .random-home-btn {
        height: calc(40px * (0.75 + 0.25 * var(--release-scale, 1)));
        padding: 0 calc(16px * (0.75 + 0.25 * var(--release-scale, 1)));
        border-radius: 999px;
        background: linear-gradient(135deg, rgba(var(--accent-rgb), 0.18), rgba(168, 85, 247, 0.16));
        border: 1px solid rgba(var(--accent-rgb), 0.34);
        color: var(--main-text-color);
        font-size: calc(13px * (0.75 + 0.25 * var(--release-scale, 1)));
        font-weight: 700;
        white-space: nowrap;
        flex-shrink: 0;
        transition: transform 0.16s ease, box-shadow 0.2s ease, background 0.2s ease;
    }

    .random-home-btn:hover {
        background: linear-gradient(135deg, var(--accent-color), var(--accent-deep));
        color: #fff;
        border-color: transparent;
        transform: translateY(-1px);
        box-shadow: 0 6px 18px rgba(var(--accent-rgb), 0.38);
    }
</style>
