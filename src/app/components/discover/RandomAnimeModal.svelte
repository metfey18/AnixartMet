<script>
    import { createEventDispatcher, onMount, onDestroy } from "svelte";
    import CloseIcon from "../../icons/close.svg";
    import Icon from "../elements/Icon.svelte";
    import {
        watchTogetherStore,
        addWatchTogetherSuggestion,
    } from "../stores/watchTogetherStore.js";

    export let showed = true;

    const dispatch = createEventDispatcher();
    const GENRES_STORAGE_KEY = "rnd_selected_genres";
    const GENRES_MODE_KEY = "rnd_genres_mode";
    const MAX_SELECTED_GENRES = 20;

    // Exact genre strings from Anixart API catalog
    const ALL_GENRES = [
        "экшен", "приключения", "комедия", "драма", "фэнтези", "романтика",
        "фантастика", "повседневность", "триллер", "детектив", "ужасы", "тайна",
        "психологическое", "сверхъестественное", "исэкай", "школа", "сёнен",
        "сэйнэн", "сёдзё", "дзёсей", "детское", "спорт", "командный спорт",
        "меха", "магия", "боевые искусства", "супер сила", "гарем", "реверс-гарем",
        "этти", "исторический", "военное", "самураи", "вампиры", "мифология",
        "городское фэнтези", "выживание", "космос", "видеоигры", "музыка",
        "пародия", "гэг-юмор", "иясикэй", "гурман", "жестокость", "медицина",
        "работа", "реинкарнация", "путешествие во времени", "злодейка",
        "организованная преступность", "игра с высокими ставками",
        "стратегические игры", "хулиганы", "забота о детях", "взрослые персонажи",
        "любовный многоугольник", "романтический подтекст", "культура отаку",
        "изобразительное искусство", "антропоморфизм", "кроссдрессинг",
        "магическая смена пола", "махо-сёдзё", "идолы (жен.)", "идолы (муж.)",
        "сёнен-ай", "сёдзё-ай", "авангард", "cgdct"
    ];

    function loadSavedGenres() {
        try {
            const parsed = JSON.parse(localStorage.getItem(GENRES_STORAGE_KEY) || "[]");
            if (Array.isArray(parsed)) {
                return parsed
                    .map((g) => String(g).trim().toLowerCase())
                    .filter((g) => ALL_GENRES.includes(g))
                    .slice(0, MAX_SELECTED_GENRES);
            }
        } catch {
            // ignore
        }
        return [];
    }

    function loadSavedGenresMode() {
        try {
            const v = Number(localStorage.getItem(GENRES_MODE_KEY));
            return v === 0 ? 0 : 1; // 1 = OR (любой из), 0 = AND (все выбранные)
        } catch {
            return 1;
        }
    }

    let mode = window.anixSession ? "taste" : "random"; // "taste" | "genres" | "random"
    let loading = false;
    let error = "";
    let picked = null;
    let matchedGenres = [];
    let topGenres = []; // [{ name, weight }]
    let selectedGenres = loadSavedGenres();
    let genresMode = loadSavedGenresMode(); // 1 = any (OR), 0 = all (AND)
    let genreSearch = "";
    let pickerOpen = true;
    let excludedIds = new Set();
    let rolledIds = new Set();
    let tasteLoaded = false;
    let suggested = false;

    $: wt = $watchTogetherStore;
    $: filteredGenres = (() => {
        const q = genreSearch.trim().toLowerCase();
        if (!q) return ALL_GENRES;
        return ALL_GENRES.filter((g) => g.includes(q));
    })();

    function saveGenrePrefs() {
        try {
            localStorage.setItem(GENRES_STORAGE_KEY, JSON.stringify(selectedGenres));
            localStorage.setItem(GENRES_MODE_KEY, String(genresMode));
        } catch {
            // ignore
        }
    }

    function toggleGenre(genre) {
        error = "";
        if (selectedGenres.includes(genre)) {
            selectedGenres = selectedGenres.filter((g) => g !== genre);
        } else {
            if (selectedGenres.length >= MAX_SELECTED_GENRES) {
                error = `Можно выбрать не более ${MAX_SELECTED_GENRES} жанров.`;
                return;
            }
            selectedGenres = [...selectedGenres, genre];
        }
        rolledIds.clear();
        saveGenrePrefs();
    }

    function clearSelectedGenres() {
        selectedGenres = [];
        rolledIds.clear();
        error = "";
        saveGenrePrefs();
    }

    function setGenresMode(nextMode) {
        if (genresMode === nextMode) return;
        genresMode = nextMode;
        rolledIds.clear();
        error = "";
        saveGenrePrefs();
    }

    async function fillFromTaste() {
        if (!window.anixSession?.id) return;
        await loadTasteProfile();
        if (!topGenres.length) return;
        const next = [];
        for (const g of topGenres) {
            const lower = g.name.toLowerCase();
            if (ALL_GENRES.includes(lower) && !next.includes(lower)) {
                next.push(lower);
            }
            if (next.length >= 4) break;
        }
        if (next.length) {
            selectedGenres = next;
            rolledIds.clear();
            error = "";
            saveGenrePrefs();
        }
    }

    function close() {
        dispatch("closeModal");
    }

    function parseGenres(raw) {
        if (Array.isArray(raw)) return raw.map((g) => String(g).trim()).filter(Boolean);
        if (typeof raw === "string") {
            return raw.split(",").map((g) => g.trim()).filter(Boolean);
        }
        return [];
    }

    async function loadTasteProfile() {
        if (tasteLoaded || !window.anixSession?.id || !window.anixApi) return;
        tasteLoaded = true;
        const weights = new Map();
        const addWeight = (genre, amount) => {
            const g = String(genre || "").trim();
            if (!g) return;
            weights.set(g, (weights.get(g) || 0) + amount);
        };

        try {
            const [profileRes, favRes, watchingRes, completedRes, droppedRes] = await Promise.all([
                window.anixApi.profile.get(window.anixSession.id).catch(() => null),
                window.anixApi.favorite.all(1, 0, 0).catch(() => null),
                window.anixApi.profileList.get(1, 0, 0).catch(() => null),
                window.anixApi.profileList.get(3, 0, 0).catch(() => null),
                window.anixApi.profileList.get(5, 0, 0).catch(() => null),
            ]);

            // 1. Favorite genres from Anixart profile chart
            const pref = profileRes?.profile?.preferred_genres;
            if (Array.isArray(pref)) {
                for (const item of pref) {
                    if (item?.name) {
                        addWeight(item.name, Number(item.percentage) || 10);
                    }
                }
            }

            // 2. Genres from Favorites list (strong bonus)
            for (const rel of favRes?.content || []) {
                for (const g of parseGenres(rel?.genres)) {
                    addWeight(g, 18);
                }
            }

            // 3. Genres from Watching list + build exclusion set
            for (const rel of watchingRes?.content || []) {
                if (rel?.id) excludedIds.add(rel.id);
                for (const g of parseGenres(rel?.genres)) {
                    addWeight(g, 8);
                }
            }
            for (const rel of completedRes?.content || []) {
                if (rel?.id) excludedIds.add(rel.id);
            }
            for (const rel of droppedRes?.content || []) {
                if (rel?.id) excludedIds.add(rel.id);
            }

            topGenres = Array.from(weights.entries())
                .map(([name, weight]) => ({ name, weight: Math.round(weight) }))
                .sort((a, b) => b.weight - a.weight)
                .slice(0, 8);
        } catch {
            topGenres = [];
        }
    }

    function pickWeighted(items, count = 1) {
        const pool = [...items];
        const chosen = [];
        while (pool.length && chosen.length < count) {
            const total = pool.reduce((s, x) => s + Math.max(1, x.weight), 0);
            let r = Math.random() * total;
            let idx = 0;
            for (let i = 0; i < pool.length; i++) {
                r -= Math.max(1, pool[i].weight);
                if (r <= 0) {
                    idx = i;
                    break;
                }
            }
            chosen.push(pool.splice(idx, 1)[0].name);
        }
        return chosen;
    }

    async function rollAnime() {
        loading = true;
        error = "";
        suggested = false;
        matchedGenres = [];

        try {
            if ((mode === "taste" || mode === "genres") && window.anixSession?.id) {
                await loadTasteProfile();
            }

            let candidates = [];
            let chosenGenres = [];

            if (mode === "genres") {
                if (!selectedGenres.length) {
                    error = "Выберите хотя бы один жанр ниже.";
                    picked = null;
                    return;
                }
                chosenGenres = [...selectedGenres];
                const maxPage = genresMode === 0 ? 3 : 6;
                const randomPage = Math.floor(Math.random() * maxPage);
                const filterPayload = {
                    genres: chosenGenres,
                    genres_mode: genresMode,
                    sort: Math.random() < 0.55 ? 1 : 0,
                    ...(window.anixSession?.id ? { profile_list_exclusions: [3, 5] } : {}),
                };
                let res = await window.anixApi.filter.get(filterPayload, randomPage, true).catch(() => null);
                candidates = Array.isArray(res?.content) ? res.content : [];
                if (!candidates.length && randomPage !== 0) {
                    res = await window.anixApi.filter.get(filterPayload, 0, true).catch(() => null);
                    candidates = Array.isArray(res?.content) ? res.content : [];
                }
                if (!candidates.length && genresMode === 0) {
                    picked = null;
                    throw new Error("По всем выбранным жанрам ничего не найдено. Попробуйте режим «Любой из» или уберите часть жанров.");
                }
            } else if (mode === "taste" && topGenres.length > 0) {
                // Pick 1-2 favorite genres weighted by user taste
                chosenGenres = pickWeighted(topGenres, Math.random() < 0.45 && topGenres.length >= 2 ? 2 : 1);
                const randomPage = Math.floor(Math.random() * 4);
                const filterPayload = {
                    genres: chosenGenres,
                    sort: Math.random() < 0.65 ? 1 : 0, // lean toward higher-rated / popular
                    profile_list_exclusions: [3, 5],
                };
                let res = await window.anixApi.filter.get(filterPayload, randomPage, true).catch(() => null);
                candidates = Array.isArray(res?.content) ? res.content : [];
                if (!candidates.length && randomPage !== 0) {
                    res = await window.anixApi.filter.get(filterPayload, 0, true).catch(() => null);
                    candidates = Array.isArray(res?.content) ? res.content : [];
                }
                if (!candidates.length && chosenGenres.length > 1) {
                    res = await window.anixApi.filter.get({ genres: [chosenGenres[0]], sort: 1 }, 0, true).catch(() => null);
                    candidates = Array.isArray(res?.content) ? res.content : [];
                }
                if (!candidates.length) {
                    const rec = await window.anixApi.discover.recommendations(0).catch(() => null);
                    candidates = Array.isArray(rec?.content) ? rec.content : [];
                }
            } else {
                const randomPage = Math.floor(Math.random() * 35);
                const sort = Math.floor(Math.random() * 3);
                let res = await window.anixApi.filter.get({ sort, status_id: null, category_id: null }, randomPage, true).catch(() => null);
                candidates = Array.isArray(res?.content) ? res.content : [];
                if (!candidates.length) {
                    res = await window.anixApi.filter.get({ sort: 0, status_id: null, category_id: null }, 0, true).catch(() => null);
                    candidates = Array.isArray(res?.content) ? res.content : [];
                }
            }

            const filtered = candidates.filter(
                (r) => r?.id && !rolledIds.has(r.id) && (mode === "random" || !excludedIds.has(r.id))
            );
            const finalPool = filtered.length ? filtered : candidates.filter((r) => r?.id);

            if (!finalPool.length) {
                throw new Error("Не удалось подобрать аниме. Попробуйте ещё раз.");
            }

            const choice = finalPool[Math.floor(Math.random() * finalPool.length)];
            rolledIds.add(choice.id);
            picked = choice;

            const choiceGenres = parseGenres(choice.genres);
            const highlightSet = mode === "genres"
                ? new Set(selectedGenres.map((g) => g.toLowerCase()))
                : new Set(topGenres.map((g) => g.name.toLowerCase()));
            matchedGenres = choiceGenres.filter((g) => highlightSet.has(g.toLowerCase()));
            if (!matchedGenres.length && chosenGenres.length) {
                matchedGenres = chosenGenres;
            }
        } catch (err) {
            error = err?.message || "Ошибка подбора аниме";
        } finally {
            loading = false;
        }
    }

    function openRelease() {
        if (!picked?.id) return;
        window.updateViewportComponent(8, { id: picked.id });
        close();
    }

    function suggestToRoom() {
        if (!picked?.id) return;
        addWatchTogetherSuggestion({
            releaseId: picked.id,
            title: picked.title_ru || picked.title_original || `Релиз #${picked.id}`,
            titleOriginal: picked.title_original || "",
            image: picked.image || "",
            episodesTotal: Number.isInteger(picked.episodes_total) ? picked.episodes_total : null,
            episodesReleased: Number.isInteger(picked.episodes_released) ? picked.episodes_released : null,
            year: picked.year ?? "",
        });
        suggested = true;
    }

    function onKeyDown(e) {
        if (e.key === "Escape") close();
    }

    onMount(() => {
        window.addEventListener("keydown", onKeyDown);
        rollAnime();
    });

    onDestroy(() => {
        window.removeEventListener("keydown", onKeyDown);
    });
</script>

{#if showed}
    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
    <div class="rnd-backdrop" onclick={close}>
        <div class="rnd-modal flex-column" onclick={(e) => e.stopPropagation()}>
            <div class="rnd-header flex-row">
                <div class="flex-column">
                    <span class="rnd-title">🎲 Случайное аниме</span>
                    <span class="rnd-subtitle">По любимым вкусам, по выбранным жанрам или полный рандом</span>
                </div>
                <button class="rnd-close" onclick={close} aria-label="Закрыть">
                    <Icon src={CloseIcon} varColor="--main-text-color" size={{ width: 16, height: 16 }} />
                </button>
            </div>

            <div class="rnd-tabs flex-row">
                <button
                    class="rnd-tab"
                    class:rnd-tab-active={mode === "taste"}
                    disabled={!window.anixSession}
                    onclick={() => {
                        mode = "taste";
                        rollAnime();
                    }}
                >
                    ✨ По моим вкусам
                </button>
                <button
                    class="rnd-tab"
                    class:rnd-tab-active={mode === "genres"}
                    onclick={() => {
                        mode = "genres";
                        pickerOpen = true;
                        error = "";
                        if (selectedGenres.length) {
                            rollAnime();
                        } else {
                            picked = null;
                        }
                    }}
                >
                    🏷 По жанрам{#if selectedGenres.length}{` (${selectedGenres.length})`}{/if}
                </button>
                <button
                    class="rnd-tab"
                    class:rnd-tab-active={mode === "random"}
                    onclick={() => {
                        mode = "random";
                        rollAnime();
                    }}
                >
                    🎲 Полный рандом
                </button>
            </div>

            {#if mode === "taste" && topGenres.length > 0}
                <div class="rnd-taste-bar flex-row">
                    <span class="rnd-taste-label">Твои жанры:</span>
                    {#each topGenres.slice(0, 6) as g}
                        <span class="rnd-genre-chip">{g.name}</span>
                    {/each}
                </div>
            {:else if mode === "genres"}
                <div class="rnd-genres-panel flex-column">
                    <div class="rnd-genres-top flex-row">
                        <div class="rnd-mode-switch flex-row">
                            <button
                                type="button"
                                class="rnd-mode-btn"
                                class:rnd-mode-active={genresMode === 1}
                                onclick={() => setGenresMode(1)}
                                title="Попадается аниме, у которого есть хотя бы один из выбранных жанров"
                            >
                                Любой из
                            </button>
                            <button
                                type="button"
                                class="rnd-mode-btn"
                                class:rnd-mode-active={genresMode === 0}
                                onclick={() => setGenresMode(0)}
                                title="Попадается аниме, у которого есть все выбранные жанры сразу"
                            >
                                Все сразу
                            </button>
                        </div>
                        <input
                            type="text"
                            class="rnd-genre-search"
                            placeholder="Найти жанр..."
                            bind:value={genreSearch}
                        />
                        {#if window.anixSession}
                            <button
                                type="button"
                                class="rnd-mini-action"
                                onclick={fillFromTaste}
                                title="Подставить жанры из профиля и избранного"
                            >
                                Из вкусов
                            </button>
                        {/if}
                        {#if selectedGenres.length}
                            <button type="button" class="rnd-mini-action" onclick={clearSelectedGenres}>
                                Сбросить
                            </button>
                        {/if}
                        <button
                            type="button"
                            class="rnd-mini-action"
                            onclick={() => (pickerOpen = !pickerOpen)}
                        >
                            {pickerOpen ? "Скрыть" : "Показать"}
                        </button>
                    </div>

                    {#if selectedGenres.length > 0}
                        <div class="rnd-selected-bar flex-row">
                            <span class="rnd-taste-label">Выбрано:</span>
                            {#each selectedGenres as sg (sg)}
                                <button
                                    type="button"
                                    class="rnd-genre-sel-chip"
                                    onclick={() => toggleGenre(sg)}
                                    title="Убрать жанр"
                                >
                                    {sg} ×
                                </button>
                            {/each}
                        </div>
                    {/if}

                    {#if pickerOpen}
                        <div class="rnd-genre-grid">
                            {#each filteredGenres as g (g)}
                                <button
                                    type="button"
                                    class="rnd-genre-pick"
                                    class:rnd-genre-pick-active={selectedGenres.includes(g)}
                                    onclick={() => toggleGenre(g)}
                                >
                                    {g}
                                </button>
                            {/each}
                            {#if filteredGenres.length === 0}
                                <span class="rnd-taste-label">Жанр не найден</span>
                            {/if}
                        </div>
                    {/if}
                </div>
            {/if}

            {#if error}
                <div class="rnd-error">{error}</div>
            {/if}

            <div class="rnd-body">
                {#if loading}
                    <div class="rnd-loading">Подбираю идеальное аниме...</div>
                {:else if picked}
                    <div class="rnd-card flex-row">
                        <img
                            class="rnd-poster"
                            src={picked.image || "./assets/images/no_image.jpg"}
                            alt={picked.title_ru}
                        />
                        <div class="rnd-info flex-column">
                            <span class="rnd-anime-title">{picked.title_ru}</span>
                            {#if picked.title_original}
                                <span class="rnd-anime-orig">{picked.title_original}</span>
                            {/if}
                            <div class="rnd-meta flex-row">
                                {#if picked.year}<span>{picked.year}</span>{/if}
                                {#if picked.grade}<span>★ {Number(picked.grade).toFixed(2)}</span>{/if}
                                <span>{utils.returnEpisodeString(picked)} эп.</span>
                            </div>
                            {#if matchedGenres.length > 0 && (mode === "taste" || mode === "genres")}
                                <div class="rnd-matched flex-row">
                                    <span class="rnd-matched-label">Совпало:</span>
                                    {#each matchedGenres as mg}
                                        <span class="rnd-genre-match">{mg}</span>
                                    {/each}
                                </div>
                            {:else if picked.genres}
                                <div class="rnd-matched flex-row">
                                    {#each parseGenres(picked.genres).slice(0, 5) as g}
                                        <span class="rnd-genre-chip">{g}</span>
                                    {/each}
                                </div>
                            {/if}
                            <p class="rnd-desc">{picked.description || "Описание отсутствует."}</p>
                        </div>
                    </div>
                {:else if mode === "genres"}
                    <div class="rnd-loading">
                        Выберите один или несколько жанров выше и нажмите «🎲 Подобрать»
                    </div>
                {/if}
            </div>

            <div class="rnd-actions flex-row">
                <button
                    class="rnd-btn"
                    disabled={loading || (mode === "genres" && !selectedGenres.length)}
                    onclick={rollAnime}
                >
                    {picked ? "🎲 Ещё вариант" : "🎲 Подобрать"}
                </button>
                {#if wt.active && picked}
                    <button class="rnd-btn rnd-btn-wt" disabled={suggested} onclick={suggestToRoom}>
                        {suggested ? "Предложено ✓" : "+ В комнату"}
                    </button>
                {/if}
                <button class="rnd-btn rnd-btn-primary" disabled={!picked || loading} onclick={openRelease}>
                    Открыть релиз
                </button>
            </div>
        </div>
    </div>
{/if}

<style>
    .rnd-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.65);
        z-index: 70;
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .rnd-modal {
        width: 760px;
        max-width: calc(100vw - 44px);
        max-height: calc(100vh - 48px);
        overflow-y: auto;
        background: var(--background-color);
        border: 1px solid var(--alt-gray-background-color, #2c2828);
        border-radius: 16px;
        padding: 18px 22px;
        box-sizing: border-box;
        gap: 10px;
        color: var(--main-text-color);
    }

    .rnd-header {
        justify-content: space-between;
        align-items: center;
    }

    .rnd-title {
        font-size: 20px;
        font-weight: 700;
    }

    .rnd-subtitle {
        font-size: 12.5px;
        color: var(--secondary-text-color);
    }

    .rnd-close {
        width: 34px;
        height: 34px;
        border-radius: 10px;
        background: var(--alt-background-color);
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .rnd-tabs {
        gap: 8px;
    }

    .rnd-tab {
        flex: 1;
        height: 36px;
        border-radius: 10px;
        background: var(--alt-background-color);
        color: var(--secondary-text-color);
        font-weight: 600;
        font-size: 13.5px;
    }

    .rnd-tab-active {
        background: var(--slider-button-active-color, var(--accent-deep));
        color: #fff;
    }

    .rnd-taste-bar {
        flex-wrap: wrap;
        gap: 6px;
        align-items: center;
    }

    .rnd-taste-label,
    .rnd-matched-label {
        font-size: 12px;
        color: var(--third-text-color);
    }

    .rnd-genre-chip {
        font-size: 11px;
        padding: 2px 8px;
        border-radius: 99px;
        background: var(--alt-background-color);
        color: var(--secondary-text-color);
    }

    .rnd-genre-match {
        font-size: 11px;
        font-weight: 700;
        padding: 2px 8px;
        border-radius: 99px;
        background: rgba(82, 182, 40, 0.22);
        color: #8cf06c;
    }

    .rnd-genres-panel {
        gap: 8px;
        background: var(--alt-background-color);
        border: 1px solid var(--alt-gray-background-color, #2c2828);
        border-radius: 12px;
        padding: 10px 12px;
    }

    .rnd-genres-top {
        gap: 8px;
        align-items: center;
        flex-wrap: wrap;
    }

    .rnd-mode-switch {
        background: var(--background-color);
        border-radius: 8px;
        padding: 2px;
        gap: 2px;
    }

    .rnd-mode-btn {
        height: 26px;
        padding: 0 9px;
        border-radius: 6px;
        font-size: 11.5px;
        font-weight: 600;
        background: transparent;
        color: var(--secondary-text-color);
    }

    .rnd-mode-active {
        background: var(--slider-button-active-color, var(--accent-deep));
        color: #fff;
    }

    .rnd-genre-search {
        flex: 1;
        min-width: 140px;
        height: 30px;
        border-radius: 8px;
        border: 1px solid var(--alt-gray-background-color, #2c2828);
        background: var(--background-color);
        color: var(--main-text-color);
        padding: 0 10px;
        font-size: 12.5px;
        box-sizing: border-box;
    }

    .rnd-mini-action {
        height: 28px;
        padding: 0 10px;
        border-radius: 8px;
        font-size: 11.5px;
        font-weight: 600;
        background: var(--select-button-color);
        color: var(--main-text-color);
    }

    .rnd-selected-bar {
        flex-wrap: wrap;
        gap: 5px;
        align-items: center;
    }

    .rnd-genre-sel-chip {
        font-size: 11.5px;
        font-weight: 600;
        padding: 3px 9px;
        border-radius: 99px;
        background: var(--slider-button-active-color, var(--accent-deep));
        color: #fff;
    }

    .rnd-genre-grid {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
        max-height: 112px;
        overflow-y: auto;
        padding-right: 4px;
    }

    .rnd-genre-pick {
        font-size: 11.5px;
        padding: 4px 10px;
        border-radius: 99px;
        background: var(--background-color);
        border: 1px solid var(--alt-gray-background-color, #2c2828);
        color: var(--secondary-text-color);
        transition: background 0.12s, color 0.12s, border-color 0.12s;
    }

    .rnd-genre-pick:hover {
        color: var(--main-text-color);
        border-color: var(--secondary-text-color);
    }

    .rnd-genre-pick-active {
        background: var(--slider-button-active-color, var(--accent-deep));
        border-color: var(--slider-button-active-color, var(--accent-deep));
        color: #fff;
        font-weight: 600;
    }

    .rnd-error {
        color: #ff8e8e;
        background: rgba(190, 20, 20, 0.2);
        padding: 8px 12px;
        border-radius: 9px;
        font-size: 13px;
    }

    .rnd-body {
        min-height: 220px;
        display: flex;
        align-items: stretch;
    }

    .rnd-loading {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--secondary-text-color);
        font-size: 14px;
    }

    .rnd-card {
        width: 100%;
        background: var(--alt-background-color);
        border-radius: 14px;
        padding: 14px;
        gap: 16px;
        box-sizing: border-box;
    }

    .rnd-poster {
        width: 165px;
        height: 235px;
        border-radius: 10px;
        object-fit: cover;
        flex-shrink: 0;
        background: var(--background-color);
    }

    .rnd-info {
        flex: 1;
        min-width: 0;
        gap: 6px;
    }

    .rnd-anime-title {
        font-size: 19px;
        font-weight: 800;
    }

    .rnd-anime-orig {
        font-size: 12.5px;
        color: var(--third-text-color);
    }

    .rnd-meta {
        gap: 12px;
        font-size: 13px;
        font-weight: 600;
        color: var(--secondary-text-color);
    }

    .rnd-matched {
        flex-wrap: wrap;
        gap: 5px;
        align-items: center;
    }

    .rnd-desc {
        margin: 4px 0 0;
        font-size: 13px;
        color: var(--secondary-text-color);
        line-height: 1.45;
        overflow-y: auto;
        max-height: 128px;
    }

    .rnd-actions {
        gap: 10px;
        justify-content: flex-end;
    }

    .rnd-btn {
        height: 38px;
        padding: 0 16px;
        border-radius: 10px;
        background: var(--select-button-color);
        color: var(--main-text-color);
        font-weight: 700;
        font-size: 13.5px;
    }

    .rnd-btn-wt {
        background: rgba(82, 182, 40, 0.25);
        color: #8cf06c;
    }

    .rnd-btn-primary {
        background: var(--slider-button-active-color, var(--accent-deep));
        color: #fff;
    }

    .rnd-btn:disabled {
        opacity: 0.55;
        cursor: default;
    }
</style>
