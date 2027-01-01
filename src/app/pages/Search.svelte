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
    import { getEpisodePlayback } from "../episodePlayback.js";
    import { matchReleaseCandidate } from "../listImportHelper.js";
    import utils from "../utils";

    export let args;

    const HISTORY_KEY = "searchHistory";

    let searchMode = ["releases", "collections", "profiles", "libria", "screenshot"].includes(args?.searchMode) ? args.searchMode : "releases";
    let screenshotPreview = "";
    let screenshotUrlInput = "";
    let screenshotLoading = false;
    let screenshotError = "";
    let screenshotResults = [];
    let screenshotDrag = false;
    let screenshotMatching = false;
    let searchBy = [0, 1, 2, 3].includes(args?.searchBy) ? args.searchBy : 0; // 0: title, 1: studio, 2: director, 3: author
    let libriaSort = "FRESH_AT_DESC";
    let libriaItems = [];
    let libriaPage = 1;
    let libriaTotalPages = 1;
    let libriaBusyId = null;
    let libriaCheckEnabled = false;
    let onlyWithLibria = false;
    let libriaCheckMap = {}; // releaseId -> { hasAnixartLibria, libriaId, has1080, checking }
    let libriaChecking = false;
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

    function normalizeTitle(s) {
        return String(s || "").toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9]+/gi, " ").trim();
    }

    async function loadLibriaCatalog(reset = true) {
        if (!window.libria?.catalog) {
            errorMsg = "Каталог AniLibria недоступен";
            return;
        }
        const reqId = ++requestCounter;
        if (reset) {
            libriaPage = 1;
            loading = true;
            errorMsg = "";
        } else {
            loadingMore = true;
        }
        try {
            const q = (args?.query || "").trim();
            const res = await window.libria.catalog({
                query: q,
                sort: libriaSort,
                page: libriaPage,
                limit: 20,
            });
            if (reqId !== requestCounter) return;
            libriaTotalPages = res.totalPages || 1;
            if (reset) {
                libriaItems = res.items || [];
            } else {
                const seen = new Set(libriaItems.map((x) => x.id));
                libriaItems = [...libriaItems, ...(res.items || []).filter((x) => !seen.has(x.id))];
            }
            hasMore = libriaPage < libriaTotalPages;
        } catch (err) {
            if (reqId !== requestCounter) return;
            errorMsg = err?.message || "Не удалось загрузить каталог AniLibria";
        } finally {
            if (reqId === requestCounter) {
                loading = false;
                loadingMore = false;
            }
        }
    }

    async function watchLibriaRelease(libriaId) {
        if (!libriaId || libriaBusyId) return;
        libriaBusyId = libriaId;
        errorMsg = "";
        try {
            const rel = await window.libria.getRelease(libriaId);
            if (!rel?.episodes?.length) {
                throw new Error("У этого релиза пока нет доступных HLS-серий");
            }
            const firstEp = rel.episodes[0];
            const playback = await getEpisodePlayback(firstEp.url, "Libria", 1080, null, firstEp.directQualities);
            if (!playback) throw new Error("Не удалось получить ссылку на поток");
            window.updateViewportComponent(11, {
                src: playback.src,
                currentQuality: playback.quality,
                avaliableQuality: playback.qualities,
                release: {
                    id: rel.id,
                    title_ru: rel.titleRu || "AniLibria",
                    title_original: rel.titleOrig || "",
                    image: rel.poster || "",
                    year: rel.year,
                    related_count: 0,
                    isLibriaDirect: true,
                },
                episodes: rel.episodes,
                currentEpisode: firstEp,
                episodeSource: firstEp.source,
            });
        } catch (err) {
            errorMsg = err?.message || "Не удалось запустить серию AniLibria";
        } finally {
            libriaBusyId = null;
        }
    }

    async function openLibriaInAnixart(item) {
        if (!item?.titleRu || libriaBusyId) return;
        libriaBusyId = `ax-${item.id}`;
        try {
            const res = await anixApi.search.releases({ query: item.titleRu, searchBy: 0 }, 0);
            const list = res?.releases ?? res?.content ?? [];
            const want = normalizeTitle(item.titleRu);
            const exact = list.find((r) => normalizeTitle(r.title_ru) === want) || list[0];
            if (exact?.id) {
                window.updateViewportComponent(8, { id: exact.id });
            } else {
                errorMsg = `Релиз «${item.titleRu}» не найден на Anixart`;
            }
        } catch {
            errorMsg = "Ошибка поиска релиза на Anixart";
        } finally {
            libriaBusyId = null;
        }
    }

    async function runLibriaAvailabilityCheck(items, reqId) {
        if (!items?.length || !window.libria?.catalog) return;
        libriaChecking = true;
        const targets = items.filter((r) => !libriaCheckMap[r.id]);
        for (let i = 0; i < targets.length; i += 4) {
            if (reqId !== requestCounter || !libriaCheckEnabled) break;
            const batch = targets.slice(i, i + 4);
            await Promise.all(
                batch.map(async (rel) => {
                    let hasAnixartLibria = false;
                    let libriaId = null;
                    let has1080 = false;
                    try {
                        const typesRes = await anixApi.episode.types(rel.id);
                        const libDubs = (typesRes?.types || []).filter((t) => /libri|либри|anilib/i.test(t.name));
                        for (const t of libDubs) {
                            const srcRes = await anixApi.episode.sources(rel.id, t.id);
                            if ((srcRes?.sources || []).some((s) => s.name === "Libria" || s.name === "Liberty")) {
                                hasAnixartLibria = true;
                                break;
                            }
                        }
                    } catch {}
                    try {
                        const cat = await window.libria.catalog({ query: rel.title_ru, sort: "RATING_DESC", page: 1, limit: 5 });
                        const wantRu = normalizeTitle(rel.title_ru);
                        const wantOrig = normalizeTitle(rel.title_original);
                        const match = (cat?.items || []).find((it) => {
                            const m = normalizeTitle(it.titleRu);
                            const o = normalizeTitle(it.titleOrig);
                            const titleOk = (wantRu && m === wantRu) || (wantOrig && (o === wantOrig || m === wantOrig));
                            const yearOk = !rel.year || !it.year || Math.abs(Number(it.year) - Number(rel.year)) <= 1;
                            return titleOk && yearOk;
                        });
                        if (match) {
                            libriaId = match.id;
                            has1080 = true;
                        }
                    } catch {}
                    if (reqId === requestCounter) {
                        libriaCheckMap = {
                            ...libriaCheckMap,
                            [rel.id]: { hasAnixartLibria, libriaId, has1080 },
                        };
                    }
                }),
            );
        }
        if (reqId === requestCounter) libriaChecking = false;
    }

    async function executeSearch(reset = true) {
        if (searchMode === "libria") {
            await loadLibriaCatalog(reset);
            return;
        }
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
            libriaCheckMap = {};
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
                if (libriaCheckEnabled) {
                    runLibriaAvailabilityCheck(items, reqId);
                }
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
        if (searchMode === "libria") {
            libriaPage += 1;
            loadLibriaCatalog(false);
            return;
        }
        page += 1;
        executeSearch(false);
    }

    function inputEvent(e) {
        args.query = e.currentTarget.value;
        clearTimeout(timeout);
        if (searchMode === "libria") {
            timeout = setTimeout(() => loadLibriaCatalog(true), 420);
            return;
        }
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
        errorMsg = "";
        screenshotError = "";
        if (nextMode === "libria") {
            loadLibriaCatalog(true);
        } else if (nextMode !== "screenshot" && (args?.query || "").trim()) {
            executeSearch(true);
        }
    }

    function formatTraceTime(sec) {
        if (!Number.isFinite(sec) || sec < 0) return "";
        const total = Math.floor(sec);
        const m = Math.floor(total / 60);
        const s = total % 60;
        return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    }

    async function matchScreenshotResultsInAnixart(items, reqId) {
        screenshotMatching = true;
        const limit = Math.min(items.length, 5);
        for (let i = 0; i < limit; i++) {
            if (reqId !== requestCounter) break;
            const r = items[i];
            const queries = Array.from(new Set([r.titleEnglish, r.titleRomaji].filter(Boolean)));
            const collected = [];
            const seen = new Set();
            for (const q of queries) {
                try {
                    const res = await anixApi.search.releases({ query: q, searchBy: 0 }, 0);
                    for (const rel of (res?.releases ?? res?.content ?? [])) {
                        if (rel?.id && !seen.has(rel.id)) {
                            seen.add(rel.id);
                            collected.push(rel);
                        }
                    }
                    const prelim = matchReleaseCandidate(
                        { titleRu: "", titleEng: r.titleEnglish, titleOrig: r.titleRomaji, altTitles: r.synonyms, year: r.year },
                        collected
                    );
                    if (prelim.confidence === "high") {
                        screenshotResults = screenshotResults.map((x, idx) => (idx === i ? { ...x, anixartRelease: prelim.release } : x));
                        break;
                    }
                } catch {}
            }
            if (reqId !== requestCounter) break;
            const best = matchReleaseCandidate(
                { titleRu: "", titleEng: r.titleEnglish, titleOrig: r.titleRomaji, altTitles: r.synonyms, year: r.year },
                collected
            );
            if (best.release && !screenshotResults[i]?.anixartRelease) {
                screenshotResults = screenshotResults.map((x, idx) => (idx === i ? { ...x, anixartRelease: best.release } : x));
            }
        }
        if (reqId === requestCounter) screenshotMatching = false;
    }

    async function runScreenshotDataSearch(dataUrl) {
        if (!dataUrl || !window.screenshotSearch) return;
        const reqId = ++requestCounter;
        screenshotPreview = dataUrl;
        screenshotError = "";
        screenshotResults = [];
        screenshotLoading = true;
        try {
            const res = await window.screenshotSearch.searchDataUrl(dataUrl);
            if (reqId !== requestCounter) return;
            if (!res?.ok) {
                screenshotError = res?.error || "Не удалось распознать скриншот";
                return;
            }
            screenshotResults = (res.results || []).map((x) => ({ ...x, anixartRelease: null }));
            if (screenshotResults.length > 0) {
                matchScreenshotResultsInAnixart(screenshotResults, reqId);
            }
        } catch (err) {
            if (reqId === requestCounter) screenshotError = err?.message || "Ошибка при поиске";
        } finally {
            if (reqId === requestCounter) screenshotLoading = false;
        }
    }

    async function handlePickScreenshot() {
        if (screenshotLoading || !window.screenshotSearch) return;
        try {
            const res = await window.screenshotSearch.pickFile();
            if (res?.canceled) return;
            if (!res?.ok || !res.dataUrl) {
                screenshotError = res?.error || "Не удалось открыть изображение";
                return;
            }
            await runScreenshotDataSearch(res.dataUrl);
        } catch (err) {
            screenshotError = err?.message || "Ошибка выбора файла";
        }
    }

    async function handleScreenshotUrlSearch() {
        if (screenshotLoading || !screenshotUrlInput.trim() || !window.screenshotSearch) return;
        const reqId = ++requestCounter;
        const url = screenshotUrlInput.trim();
        screenshotPreview = url;
        screenshotError = "";
        screenshotResults = [];
        screenshotLoading = true;
        try {
            const res = await window.screenshotSearch.searchUrl(url);
            if (reqId !== requestCounter) return;
            if (!res?.ok) {
                screenshotError = res?.error || "Не удалось найти по ссылке";
                return;
            }
            screenshotResults = (res.results || []).map((x) => ({ ...x, anixartRelease: null }));
            if (screenshotResults.length > 0) {
                matchScreenshotResultsInAnixart(screenshotResults, reqId);
            }
        } catch (err) {
            if (reqId === requestCounter) screenshotError = err?.message || "Ошибка при поиске по ссылке";
        } finally {
            if (reqId === requestCounter) screenshotLoading = false;
        }
    }

    function readImageFileToDataUrl(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ""));
            reader.onerror = () => reject(new Error("Не удалось прочитать изображение"));
            reader.readAsDataURL(file);
        });
    }

    async function handleScreenshotDrop(e) {
        e.preventDefault();
        screenshotDrag = false;
        if (screenshotLoading) return;
        const file = e.dataTransfer?.files?.[0];
        if (!file) return;
        if (!file.type?.startsWith("image/")) {
            screenshotError = "Перетащи именно изображение (PNG, JPG, WebP, GIF).";
            return;
        }
        try {
            const dataUrl = await readImageFileToDataUrl(file);
            await runScreenshotDataSearch(dataUrl);
        } catch (err) {
            screenshotError = err?.message || "Ошибка чтения файла";
        }
    }

    async function handleWindowPaste(e) {
        if (searchMode !== "screenshot" || screenshotLoading) return;
        const items = e.clipboardData?.items;
        if (!items) return;
        for (const it of items) {
            if (it.type?.startsWith("image/")) {
                const file = it.getAsFile();
                if (!file) continue;
                e.preventDefault();
                try {
                    const dataUrl = await readImageFileToDataUrl(file);
                    await runScreenshotDataSearch(dataUrl);
                } catch (err) {
                    screenshotError = err?.message || "Не удалось прочитать скриншот из буфера";
                }
                return;
            }
        }
    }

    function setLibriaSort(nextSort) {
        if (libriaSort === nextSort) return;
        libriaSort = nextSort;
        loadLibriaCatalog(true);
    }

    function toggleLibriaCheck() {
        libriaCheckEnabled = !libriaCheckEnabled;
        if (!libriaCheckEnabled) {
            onlyWithLibria = false;
            return;
        }
        if (results.length > 0) {
            runLibriaAvailabilityCheck(results, requestCounter);
        }
    }

    $: displayedReleases = onlyWithLibria && libriaCheckEnabled
        ? results.filter((r) => libriaCheckMap[r.id]?.hasAnixartLibria || libriaCheckMap[r.id]?.has1080)
        : results;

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
        window.addEventListener("paste", handleWindowPaste);
        if (args?.focusInput || (!args?.query && searchMode !== "libria" && searchMode !== "screenshot")) {
            setTimeout(() => searchBoxElement?.focus(), 60);
        }
        if (searchMode === "libria") {
            loadLibriaCatalog(true);
        } else if (searchMode !== "screenshot" && (args?.query || "").trim()) {
            executeSearch(true);
        }
    });

    onDestroy(() => {
        window.removeEventListener("paste", handleWindowPaste);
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
        <button class="s-pill s-pill-libria" class:s-pill-active={searchMode === "libria"} onclick={() => setMode("libria")}>⚡ AniLibria 1080p</button>
        <button class="s-pill s-pill-shot" class:s-pill-active={searchMode === "screenshot"} onclick={() => setMode("screenshot")}>📷 По скриншоту</button>
        <button class="s-pill" class:s-pill-active={searchMode === "collections"} onclick={() => setMode("collections")}>Коллекции</button>
        <button class="s-pill" class:s-pill-active={searchMode === "profiles"} onclick={() => setMode("profiles")}>Профили</button>

        {#if searchMode === "releases"}
            <span class="s-sep"></span>
            <button class="s-sub" class:s-sub-active={searchBy === 0} onclick={() => setSearchBy(0)}>По названию</button>
            <button class="s-sub" class:s-sub-active={searchBy === 1} onclick={() => setSearchBy(1)}>По студии</button>
            <button class="s-sub" class:s-sub-active={searchBy === 2} onclick={() => setSearchBy(2)}>По режиссёру</button>
            <button class="s-sub" class:s-sub-active={searchBy === 3} onclick={() => setSearchBy(3)}>По автору</button>
            <span class="s-sep"></span>
            <button class="s-sub s-libria-toggle" class:s-sub-active={libriaCheckEnabled} onclick={toggleLibriaCheck}>
                {libriaChecking ? "⏳ Проверяю 1080p..." : "🔎 Проверить AniLibria 1080p"}
            </button>
            {#if libriaCheckEnabled}
                <button class="s-sub s-libria-toggle" class:s-sub-active={onlyWithLibria} onclick={() => (onlyWithLibria = !onlyWithLibria)}>
                    Только с 1080p
                </button>
            {/if}
        {:else if searchMode === "libria"}
            <span class="s-sep"></span>
            <button class="s-sub" class:s-sub-active={libriaSort === "FRESH_AT_DESC"} onclick={() => setLibriaSort("FRESH_AT_DESC")}>Свежие</button>
            <button class="s-sub" class:s-sub-active={libriaSort === "RATING_DESC"} onclick={() => setLibriaSort("RATING_DESC")}>Популярные</button>
            <button class="s-sub" class:s-sub-active={libriaSort === "YEAR_DESC"} onclick={() => setLibriaSort("YEAR_DESC")}>По году</button>
        {/if}
    </div>

    {#if !args.query && searchMode !== "libria" && searchMode !== "screenshot" && searchHistory.length > 0}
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
    {:else if searchMode === "screenshot"}
        <div class="shot-wrap flex-column">
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <div
                class="shot-drop flex-column"
                class:shot-drag={screenshotDrag}
                role="button"
                tabindex="0"
                ondragover={(e) => { e.preventDefault(); screenshotDrag = true; }}
                ondragleave={() => { screenshotDrag = false; }}
                ondrop={handleScreenshotDrop}
                onclick={handlePickScreenshot}
                onkeydown={(e) => { if (e.key === "Enter" || e.key === " ") handlePickScreenshot(); }}
            >
                {#if screenshotPreview}
                    <img class="shot-preview-img" src={screenshotPreview} alt="Скриншот" />
                {:else}
                    <div class="shot-icon">📷</div>
                {/if}
                <span class="shot-drop-title">
                    {screenshotLoading ? "Ищу сцену в базе trace.moe..." : "Выбери скриншот, перетащи сюда или нажми Ctrl+V"}
                </span>
                <span class="shot-drop-hint">Работает с Win+Shift+S! Поддерживаются PNG, JPG, WebP, GIF до 25 МБ</span>
            </div>

            <div class="shot-url-row flex-row">
                <input
                    type="text"
                    class="shot-url-input"
                    bind:value={screenshotUrlInput}
                    placeholder="Или вставь прямую ссылку на картинку (https://...)"
                    disabled={screenshotLoading}
                    onkeydown={(e) => { if (e.key === "Enter") handleScreenshotUrlSearch(); }}
                />
                <button
                    type="button"
                    class="libria-btn primary"
                    disabled={screenshotLoading || !screenshotUrlInput.trim()}
                    onclick={handleScreenshotUrlSearch}
                >
                    Найти по URL
                </button>
            </div>

            {#if screenshotError}
                <p class="shot-error">{screenshotError}</p>
            {/if}

            {#if screenshotLoading}
                <Preloader />
            {:else if screenshotResults.length > 0}
                <span class="title">
                    Совпадения ({screenshotResults.length}){screenshotMatching ? " · подбираю карточки Anixart..." : ""}
                </span>
                <div class="libria-list flex-column">
                    {#each screenshotResults as item (`${item.anilistId}-${item.episode}-${item.from}`)}
                        {@const simPct = (item.similarity * 100).toFixed(1)}
                        {@const simLevel = item.similarity >= 0.88 ? "high" : item.similarity >= 0.75 ? "mid" : "low"}
                        <div class="libria-card shot-card flex-row">
                            <img
                                class="shot-thumb"
                                src={item.previewImage || item.cover || "./assets/images/no_image.jpg"}
                                alt={item.titleRomaji || item.titleEnglish || "Кадр"}
                                loading="lazy"
                            />
                            <div class="libria-info flex-column">
                                <div class="libria-title-row flex-row">
                                    <span class="libria-title">
                                        {item.anixartRelease?.title_ru || item.titleEnglish || item.titleRomaji || item.titleNative || "Без названия"}
                                    </span>
                                    <span class="shot-sim sim-{simLevel}">{simPct}%</span>
                                    {#if item.isAdult}
                                        <span class="shot-adult">18+</span>
                                    {/if}
                                </div>
                                <span class="libria-meta">
                                    {[
                                        item.titleEnglish && item.anixartRelease?.title_ru ? item.titleEnglish : "",
                                        item.titleRomaji && item.titleRomaji !== item.titleEnglish ? item.titleRomaji : "",
                                        item.episode != null ? `${item.episode} серия` : "",
                                        item.from != null ? formatTraceTime(item.from) : "",
                                        item.year ? `${item.year} г.` : "",
                                    ].filter(Boolean).join(" · ")}
                                </span>
                                <div class="libria-actions flex-row">
                                    {#if item.anixartRelease}
                                        <button
                                            type="button"
                                            class="libria-btn primary"
                                            onclick={() => updateViewportComponent(8, { id: item.anixartRelease.id })}
                                        >
                                            ▶ Открыть в Anixart
                                        </button>
                                    {/if}
                                    <button
                                        type="button"
                                        class="libria-btn"
                                        onclick={() => {
                                            args.query = item.titleEnglish || item.titleRomaji || item.titleNative || "";
                                            searchMode = "releases";
                                            searchBy = 0;
                                            executeSearch(true);
                                        }}
                                    >
                                        🔎 Искать по названию
                                    </button>
                                </div>
                            </div>
                        </div>
                    {/each}
                </div>
            {:else if screenshotPreview && !screenshotError}
                <p class="empty-hint">По этому кадру ничего не найдено. Попробуй менее обрезанный кадр без субтитров.</p>
            {/if}
        </div>
    {:else if searchMode === "libria"}
        {#if errorMsg}
            <p class="title" role="status">{errorMsg}</p>
        {/if}
        <span class="title">
            AniLibria · Честный 1080p HLS ({libriaItems.length}{hasMore ? "+" : ""})
        </span>
        {#if libriaItems.length === 0}
            <p class="empty-hint">Ничего не найдено в каталоге AniLibria.</p>
        {:else}
            <div class="libria-list flex-column">
                {#each libriaItems as item (item.id)}
                    <div class="libria-card flex-row">
                        <img
                            class="libria-poster"
                            src={item.poster || "./assets/images/no_image.jpg"}
                            alt={item.titleRu}
                            loading="lazy"
                        />
                        <div class="libria-info flex-column">
                            <div class="libria-title-row flex-row">
                                <span class="libria-title">{item.titleRu}</span>
                                <span class="libria-badge">1080p HLS</span>
                            </div>
                            <span class="libria-meta">
                                {[item.titleOrig, item.year ? `${item.year} г.` : "", item.episodesTotal ? `${item.episodesTotal} эп.` : ""].filter(Boolean).join(" · ")}
                            </span>
                            {#if item.description}
                                <p class="libria-desc">{item.description.slice(0, 220)}{item.description.length > 220 ? "..." : ""}</p>
                            {/if}
                            <div class="libria-actions flex-row">
                                <button
                                    type="button"
                                    class="libria-btn primary"
                                    disabled={libriaBusyId === item.id}
                                    onclick={() => watchLibriaRelease(item.id)}
                                >
                                    {libriaBusyId === item.id ? "Загрузка..." : "▶ Смотреть 1080p"}
                                </button>
                                <button
                                    type="button"
                                    class="libria-btn"
                                    disabled={libriaBusyId === `ax-${item.id}`}
                                    onclick={() => openLibriaInAnixart(item)}
                                >
                                    {libriaBusyId === `ax-${item.id}` ? "Поиск..." : "Карточка Anixart"}
                                </button>
                            </div>
                        </div>
                    </div>
                {/each}
            </div>
        {/if}
        {#if hasMore}
            <button class="load-more-btn" disabled={loadingMore} onclick={loadMore}>
                {loadingMore ? "Загрузка..." : "Загрузить ещё"}
            </button>
        {/if}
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
            {#if displayedReleases.length === 0 && onlyWithLibria}
                <p class="empty-hint">
                    {libriaChecking ? "Ищу релизы с 1080p AniLibria..." : "Среди этих результатов не найдено тайтлов с 1080p AniLibria. Попробуй вкладку «⚡ AniLibria 1080p» выше."}
                </p>
            {:else}
                {#each displayedReleases as r (r.id)}
                    {@const libInfo = libriaCheckMap[r.id]}
                    <div class="release-check-wrap">
                        {#if libriaCheckEnabled && libInfo}
                            <div class="release-libria-bar flex-row">
                                {#if libInfo.hasAnixartLibria}
                                    <span class="libria-chip chip-anix">✅ Плеер Libria в Anixart</span>
                                {/if}
                                {#if libInfo.has1080}
                                    <button
                                        type="button"
                                        class="libria-chip chip-1080"
                                        disabled={libriaBusyId === libInfo.libriaId}
                                        onclick={() => watchLibriaRelease(libInfo.libriaId)}
                                    >
                                        ⚡ Смотреть 1080p (AniLibria)
                                    </button>
                                {:else if !libInfo.hasAnixartLibria}
                                    <span class="libria-chip chip-kodik">Только Kodik (720p)</span>
                                {/if}
                            </div>
                        {/if}
                        <AnimeFullRowCard anime={r} />
                    </div>
                {/each}
            {/if}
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
        background: var(--slider-button-active-color, var(--accent-deep));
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
        background: var(--slider-button-active-color, var(--accent-deep));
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

    .s-pill-libria {
        border: 1px solid rgba(46, 204, 113, 0.35);
        color: #7ee3a2;
    }

    .s-pill-libria.s-pill-active {
        background: linear-gradient(135deg, #10b981, #059669);
        border-color: transparent;
        color: #fff;
    }

    .s-libria-toggle {
        border: 1px solid rgba(46, 204, 113, 0.25);
        color: #7ee3a2;
    }

    .s-libria-toggle.s-sub-active {
        background: rgba(16, 185, 129, 0.22);
        border-color: rgba(16, 185, 129, 0.55);
        color: #b7f5cf;
    }

    .libria-list {
        gap: 12px;
        padding: 12px 24px 0;
    }

    .libria-card {
        gap: calc(16px * (0.65 + 0.35 * var(--release-scale, 1)));
        padding: calc(12px * (0.65 + 0.35 * var(--release-scale, 1)));
        border-radius: calc(16px * (0.65 + 0.35 * var(--release-scale, 1)));
        background: var(--alt-background-color);
        border: 1px solid rgba(255, 255, 255, 0.08);
        align-items: stretch;
        transition: border-color 0.16s ease, transform 0.14s ease;
    }

    .libria-card:hover {
        border-color: rgba(16, 185, 129, 0.45);
        transform: translateY(-1px);
    }

    .libria-poster {
        width: calc(112px * var(--release-scale, 1));
        height: calc(160px * var(--release-scale, 1));
        border-radius: calc(12px * var(--release-scale, 1));
        object-fit: cover;
        flex-shrink: 0;
        background: var(--skeleton-background-color);
    }

    .libria-info {
        flex: 1;
        min-width: 0;
        gap: 6px;
    }

    .libria-title-row {
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
    }

    .libria-title {
        font-size: calc(17px * (0.55 + 0.45 * var(--release-scale, 1)));
        font-weight: 700;
        color: var(--main-text-color);
    }

    .libria-badge {
        padding: 2px 9px;
        border-radius: 99px;
        background: rgba(16, 185, 129, 0.18);
        border: 1px solid rgba(16, 185, 129, 0.45);
        color: #6ee7b7;
        font-size: calc(11px * (0.7 + 0.3 * var(--release-scale, 1)));
        font-weight: 800;
        letter-spacing: 0.03em;
    }

    .libria-meta {
        font-size: calc(12.5px * (0.65 + 0.35 * var(--release-scale, 1)));
        color: var(--secondary-text-color);
    }

    .libria-desc {
        margin: 0;
        font-size: calc(13px * (0.65 + 0.35 * var(--release-scale, 1)));
        color: var(--third-text-color);
        line-height: 1.45;
    }

    .libria-actions {
        margin-top: auto;
        gap: 8px;
        flex-wrap: wrap;
        padding-top: 6px;
    }

    .libria-btn {
        height: calc(34px * (0.7 + 0.3 * var(--release-scale, 1)));
        padding: 0 calc(14px * (0.7 + 0.3 * var(--release-scale, 1)));
        border-radius: 99px;
        background: var(--select-button-color);
        color: var(--main-text-color);
        font-size: calc(12.5px * (0.7 + 0.3 * var(--release-scale, 1)));
        font-weight: 700;
    }

    .libria-btn.primary {
        background: linear-gradient(135deg, #10b981, #059669);
        color: #fff;
    }

    .libria-btn:hover:not(:disabled) {
        filter: brightness(1.08);
    }

    .release-check-wrap {
        position: relative;
    }

    .release-libria-bar {
        gap: 8px;
        padding: 8px 28px 0;
        flex-wrap: wrap;
    }

    .libria-chip {
        padding: 3px 10px;
        border-radius: 99px;
        font-size: 11.5px;
        font-weight: 700;
    }

    .chip-anix {
        background: rgba(59, 130, 246, 0.2);
        border: 1px solid rgba(59, 130, 246, 0.4);
        color: #93c5fd;
    }

    .chip-1080 {
        background: linear-gradient(135deg, #10b981, #059669);
        color: #fff;
        cursor: pointer;
    }

    .chip-kodik {
        background: rgba(255, 255, 255, 0.06);
        color: var(--third-text-color);
    }

    .s-pill-shot.s-pill-active {
        background: linear-gradient(135deg, rgba(139, 92, 246, 0.35), rgba(var(--accent-rgb), 0.35));
        border-color: rgba(167, 139, 250, 0.65);
    }

    .shot-wrap {
        padding: 16px 28px 40px;
        gap: 14px;
        max-width: 960px;
    }

    .shot-drop {
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding: 26px 20px;
        border-radius: 16px;
        border: 1.5px dashed rgba(255, 255, 255, 0.2);
        background: rgba(255, 255, 255, 0.03);
        cursor: pointer;
        text-align: center;
        transition: border-color 0.16s ease, background-color 0.16s ease;
    }

    .shot-drop:hover,
    .shot-drag {
        border-color: rgba(var(--accent-rgb), 0.8);
        background: rgba(var(--accent-rgb), 0.08);
    }

    .shot-icon {
        font-size: 32px;
        line-height: 1;
    }

    .shot-preview-img {
        max-height: 170px;
        max-width: 100%;
        border-radius: 10px;
        object-fit: contain;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
    }

    .shot-drop-title {
        font-size: 14.5px;
        font-weight: 600;
        color: var(--main-text-color);
    }

    .shot-drop-hint {
        font-size: 12px;
        color: var(--third-text-color);
    }

    .shot-url-row {
        gap: 10px;
        align-items: center;
    }

    .shot-url-input {
        flex: 1;
        min-width: 0;
        height: 36px;
        padding: 0 14px;
        border-radius: 99px;
        border: 1px solid rgba(255, 255, 255, 0.12);
        background: var(--alt-background-color);
        color: var(--main-text-color);
        font-size: 13px;
        outline: none;
    }

    .shot-url-input:focus {
        border-color: rgba(var(--accent-rgb), 0.72);
    }

    .shot-error {
        margin: 0;
        padding: 10px 14px;
        border-radius: 10px;
        background: rgba(239, 68, 68, 0.15);
        border: 1px solid rgba(239, 68, 68, 0.38);
        color: #fecaca;
        font-size: 13px;
    }

    .shot-thumb {
        width: calc(184px * var(--release-scale, 1));
        height: calc(108px * var(--release-scale, 1));
        border-radius: calc(10px * var(--release-scale, 1));
        object-fit: cover;
        flex-shrink: 0;
        background: rgba(255, 255, 255, 0.05);
    }

    .shot-sim {
        padding: 2px 9px;
        border-radius: 99px;
        font-size: 11.5px;
        font-weight: 700;
        flex-shrink: 0;
    }

    .sim-high {
        background: rgba(34, 197, 94, 0.2);
        color: #86efac;
        border: 1px solid rgba(34, 197, 94, 0.42);
    }

    .sim-mid {
        background: rgba(245, 158, 11, 0.2);
        color: #fcd34d;
        border: 1px solid rgba(245, 158, 11, 0.42);
    }

    .sim-low {
        background: rgba(255, 255, 255, 0.08);
        color: var(--secondary-text-color);
    }

    .shot-adult {
        padding: 2px 7px;
        border-radius: 6px;
        background: rgba(239, 68, 68, 0.24);
        color: #fca5a5;
        font-size: 10.5px;
        font-weight: 800;
    }
</style>
