<script>
    import { onDestroy } from "svelte";
    import TitleElement from "../components/settings/TitleElement.svelte";
    import Separator from "../components/elements/Separator.svelte";
    import AuthPlaceholder from "../pages/AuthPlaceholder.svelte";
    import {
        IMPORT_STATUS_META,
        EXPORT_SCRIPTS,
        matchReleaseCandidate,
    } from "../listImportHelper.js";

    const SOURCES = [
        { id: "shikimori", label: "Shikimori", mode: "api", badge: "По нику", placeholder: "Никнейм или ссылка: https://shikimori.one/..." },
        { id: "mal", label: "MyAnimeList", mode: "api", badge: "По нику", placeholder: "Никнейм или ссылка: https://myanimelist.net/profile/..." },
        { id: "anilist", label: "AniList", mode: "api", badge: "По нику", placeholder: "Никнейм или ссылка: https://anilist.co/user/..." },
        { id: "lib", label: "AnimeLib / MangaLib", mode: "script", badge: "Файл / Скрипт" },
        { id: "animego", label: "AnimeGO", mode: "script", badge: "Файл / Скрипт" },
        { id: "file", label: "Файл / Текст", mode: "file", badge: "JSON / XML / TXT" },
    ];

    let selectedSource = "lib";
    let profileInput = "";
    let pastedText = "";
    let showPasteBox = false;
    let showScriptCode = false;
    let defaultStatus = 3;
    let dragActive = false;

    let enabledStatuses = { 1: true, 2: true, 3: true, 4: true, 5: true };
    let transferScores = true;
    let transferFavorites = true;
    let skipExisting = true;

    let loadingSource = false;
    let matching = false;
    let importing = false;
    let cancelled = false;
    let destroyed = false;

    let loadedFormat = "";
    let sourceItems = [];
    let rows = []; // { id, item, release, confidence, score, checked, alreadyInList, importResult }
    let statusMessage = "";
    let errorMessage = "";
    let scriptCopied = false;

    let progressDone = 0;
    let progressTotal = 0;
    let progressLabel = "";
    let summary = null;

    $: currentSource = SOURCES.find((s) => s.id === selectedSource) || SOURCES[0];
    $: activeScript = EXPORT_SCRIPTS[selectedSource] || null;
    $: filteredSourceCount = sourceItems.filter((it) => enabledStatuses[it.status] || (it.status === 0 && transferFavorites && it.favorite)).length;
    $: selectedRows = rows.filter((r) => r.checked && r.release && !(skipExisting && r.alreadyInList));
    $: matchedHighCount = rows.filter((r) => r.confidence === "high").length;
    $: matchedMedCount = rows.filter((r) => r.confidence === "medium").length;
    $: unmatchedCount = rows.filter((r) => !r.release).length;

    onDestroy(() => {
        destroyed = true;
        cancelled = true;
    });

    function sleep(ms) {
        return new Promise((r) => setTimeout(r, ms));
    }

    function resetMessages() {
        errorMessage = "";
        statusMessage = "";
        summary = null;
    }

    function applyLoadedItems(res) {
        if (!res?.items?.length) {
            errorMessage = "Не найдено ни одной записи в списке.";
            return;
        }
        sourceItems = res.items;
        loadedFormat = res.format || "Список";
        rows = [];
        summary = null;
        statusMessage = `Загружено ${res.items.length} тайтлов (${loadedFormat}). Нажмите «Найти в Anixart», чтобы проверить совпадения перед переносом.`;
    }

    async function handleFetchProfile() {
        if (loadingSource || matching || importing) return;
        resetMessages();
        const input = profileInput.trim();
        if (!input) {
            errorMessage = "Введите никнейм или ссылку на профиль.";
            return;
        }
        loadingSource = true;
        try {
            const res = await window.listImport.fetchProfile(selectedSource, input);
            if (destroyed) return;
            if (!res?.ok) {
                errorMessage = res?.error || "Не удалось загрузить профиль.";
                return;
            }
            applyLoadedItems(res);
        } catch (err) {
            if (!destroyed) errorMessage = err?.message || "Ошибка при загрузке профиля.";
        } finally {
            if (!destroyed) loadingSource = false;
        }
    }

    async function handlePickFile() {
        if (loadingSource || matching || importing) return;
        resetMessages();
        loadingSource = true;
        try {
            const res = await window.listImport.pickFile(defaultStatus);
            if (destroyed || res?.canceled) return;
            if (!res?.ok) {
                errorMessage = res?.error || "Не удалось прочитать файл.";
                return;
            }
            applyLoadedItems(res);
        } catch (err) {
            if (!destroyed) errorMessage = err?.message || "Ошибка при открытии файла.";
        } finally {
            if (!destroyed) loadingSource = false;
        }
    }

    async function handleDropFile(e) {
        e.preventDefault();
        dragActive = false;
        if (loadingSource || matching || importing) return;
        const file = e.dataTransfer?.files?.[0];
        if (!file) return;
        resetMessages();
        if (/\.gz$/i.test(file.name)) {
            errorMessage = "Файлы .gz выберите через кнопку «Выбрать файл» — так они автоматически распакуются.";
            return;
        }
        if (file.size > 25 * 1024 * 1024) {
            errorMessage = "Файл слишком большой (максимум 25 МБ).";
            return;
        }
        loadingSource = true;
        try {
            const raw = await file.text();
            const res = await window.listImport.parseText(raw, defaultStatus, file.name);
            if (destroyed) return;
            if (!res?.ok) {
                errorMessage = res?.error || "Не удалось разобрать файл.";
                return;
            }
            applyLoadedItems({ ...res, format: `${res.format} (${file.name})` });
        } catch (err) {
            if (!destroyed) errorMessage = err?.message || "Не удалось прочитать файл.";
        } finally {
            if (!destroyed) loadingSource = false;
        }
    }

    async function handleParsePasted() {
        if (loadingSource || matching || importing) return;
        resetMessages();
        if (!pastedText.trim()) {
            errorMessage = "Вставьте текст, JSON или XML со списком тайтлов.";
            return;
        }
        loadingSource = true;
        try {
            const res = await window.listImport.parseText(pastedText, defaultStatus);
            if (destroyed) return;
            if (!res?.ok) {
                errorMessage = res?.error || "Не удалось распознать список.";
                return;
            }
            applyLoadedItems(res);
        } catch (err) {
            if (!destroyed) errorMessage = err?.message || "Ошибка разбора текста.";
        } finally {
            if (!destroyed) loadingSource = false;
        }
    }

    async function copyExportScript() {
        if (!activeScript?.code) return;
        try {
            await navigator.clipboard.writeText(activeScript.code);
            scriptCopied = true;
            setTimeout(() => { scriptCopied = false; }, 2200);
        } catch {
            showScriptCode = true;
            errorMessage = "Не удалось скопировать автоматически — выделите код вручную.";
        }
    }

    async function searchAnixartForItem(item) {
        let enriched = item;
        if (item.slug && !item.titleEng && window.listImport?.enrichLib) {
            const extra = await window.listImport.enrichLib(item.slug, item.libKind).catch(() => null);
            if (extra?.ok) {
                enriched = {
                    ...item,
                    titleRu: item.titleRu || extra.titleRu || "",
                    titleEng: extra.titleEng || item.titleEng || "",
                    titleOrig: extra.titleOrig || item.titleOrig || "",
                    altTitles: Array.from(new Set([...(item.altTitles || []), ...(extra.altTitles || [])])).slice(0, 10),
                    year: item.year || extra.year || null,
                };
            }
        }

        const extraAlts = (enriched.altTitles || [])
            .filter((t) => /[a-zа-яё]/i.test(t))
            .slice(0, 2);
        const queries = Array.from(new Set(
            [enriched.titleRu, enriched.titleEng, enriched.titleOrig, ...extraAlts]
                .filter(Boolean)
                .map((q) => String(q).trim())
        ));
        const collected = [];
        const seenIds = new Set();

        for (const q of queries) {
            try {
                const res = await anixApi.search.releases({ query: q, searchBy: 0 }, 0);
                const list = res?.releases ?? res?.content ?? [];
                for (const rel of list) {
                    if (rel?.id && !seenIds.has(rel.id)) {
                        seenIds.add(rel.id);
                        collected.push(rel);
                    }
                }
                const prelim = matchReleaseCandidate(enriched, collected);
                if (prelim.confidence === "high") return { ...prelim, item: enriched };
            } catch {}
            await sleep(140);
        }
        return { ...matchReleaseCandidate(enriched, collected), item: enriched };
    }

    async function handleMatchAll() {
        if (!sourceItems.length || matching || importing) return;
        if (!window.anixSession?.token) {
            errorMessage = "Войдите в аккаунт Anixart, чтобы искать и переносить тайтлы.";
            return;
        }
        const targets = sourceItems.filter((it) => enabledStatuses[it.status] || (it.status === 0 && transferFavorites && it.favorite));
        if (!targets.length) {
            errorMessage = "Выберите хотя бы один статус для переноса.";
            return;
        }

        resetMessages();
        matching = true;
        cancelled = false;
        rows = [];
        progressDone = 0;
        progressTotal = targets.length;
        progressLabel = "Поиск совпадений в Anixart...";

        const built = [];
        for (let i = 0; i < targets.length; i++) {
            if (cancelled || destroyed) break;
            const item = targets[i];
            progressLabel = `Ищу: ${item.displayTitle}`;
            const match = await searchAnixartForItem(item);
            if (cancelled || destroyed) break;

            const alreadyInList = Boolean(match.release && Number(match.release.profile_list_status) > 0);
            built.push({
                id: `${i}-${item.displayTitle}`,
                item: match.item || item,
                release: match.release,
                confidence: match.confidence,
                score: match.score,
                alreadyInList,
                checked: match.confidence === "high" && !(skipExisting && alreadyInList),
                importResult: null,
            });
            rows = [...built];
            progressDone = i + 1;
            await sleep(190);
        }

        matching = false;
        if (cancelled) {
            statusMessage = `Поиск остановлен. Проверено ${rows.length} из ${targets.length}.`;
        } else {
            const highCount = built.filter((r) => r.confidence === "high").length;
            const medCount = built.filter((r) => r.confidence === "medium").length;
            const missCount = built.filter((r) => !r.release).length;
            const autoSelected = built.filter((r) => r.checked).length;
            statusMessage = `Готово! Найдено точно: ${highCount}, требует проверки: ${medCount}, не найдено: ${missCount}. Выбрано к переносу: ${autoSelected}.`;
        }
    }

    function setSelectionMode(mode) {
        rows = rows.map((r) => {
            if (!r.release) return { ...r, checked: false };
            const blocked = skipExisting && r.alreadyInList;
            if (mode === "none") return { ...r, checked: false };
            if (mode === "exact") return { ...r, checked: r.confidence === "high" && !blocked };
            if (mode === "all") return { ...r, checked: !blocked };
            return r;
        });
    }

    async function handleImportSelected() {
        if (importing || matching || !selectedRows.length) return;
        resetMessages();
        importing = true;
        cancelled = false;
        progressDone = 0;
        progressTotal = selectedRows.length;
        progressLabel = "Перенос в аккаунт Anixart...";

        let added = 0;
        let rated = 0;
        let favorited = 0;
        let failed = 0;

        for (let i = 0; i < selectedRows.length; i++) {
            if (cancelled || destroyed) break;
            const row = selectedRows[i];
            progressLabel = `Переношу: ${row.release.title_ru || row.item.displayTitle}`;

            let ok = false;
            try {
                if (row.item.status >= 1 && row.item.status <= 5) {
                    let res = await anixApi.profileList.add(row.release.id, row.item.status);
                    if (res?.code !== 0) {
                        await sleep(450);
                        res = await anixApi.profileList.add(row.release.id, row.item.status);
                    }
                    ok = res?.code === 0;
                    if (ok) added++;
                } else {
                    ok = true;
                }

                if (ok && transferFavorites && row.item.favorite && !row.release.is_favorite) {
                    const favRes = await anixApi.favorite.add(row.release.id).catch(() => null);
                    if (favRes?.code === 0) favorited++;
                }

                if (ok && transferScores && row.item.score5 >= 1 && row.item.score5 <= 5) {
                    const voteRes = await anixApi.release.addVote(row.release.id, row.item.score5).catch(() => null);
                    if (voteRes?.code === 0) rated++;
                }
            } catch {
                ok = false;
            }

            if (!ok) failed++;
            rows = rows.map((r) => (r.id === row.id ? { ...r, importResult: ok ? "ok" : "err", checked: ok ? false : r.checked } : r));
            progressDone = i + 1;
            await sleep(260);
        }

        importing = false;
        summary = { added, rated, favorited, failed, unmatched: unmatchedCount };
        statusMessage = cancelled
            ? `Перенос остановлен. Добавлено: ${added}, ошибок: ${failed}.`
            : `Готово! Перенесено: ${added}, оценок: ${rated}, в избранное: ${favorited}${failed ? `, ошибок: ${failed}` : ""}.`;
    }

    async function handleSaveUnmatched() {
        const lines = rows
            .filter((r) => !r.release || r.importResult === "err")
            .map((r) => {
                const st = IMPORT_STATUS_META[r.item.status]?.label || "";
                const sc = r.item.score10 ? ` | ${r.item.score10}/10` : "";
                const yr = r.item.year ? ` (${r.item.year})` : "";
                const why = r.importResult === "err" ? "[ошибка API]" : "[не найдено]";
                return `${why} ${r.item.displayTitle}${yr} — ${st}${sc}`;
            });
        if (!lines.length) return;
        const res = await window.listImport.saveReport(lines);
        if (res?.ok && !res.canceled) {
            statusMessage = `Список сохранён: ${res.filePath}`;
        }
    }
</script>

{#if !anixSession}
    <AuthPlaceholder />
{:else}
    <div class="import-page flex-column">
        <TitleElement title="Перенос списков" />
        <p class="import-sub">
            Перенесите просмотренное, планы, оценки и избранное из Shikimori, MyAnimeList, AniList, AnimeLib / MangaLib или AnimeGO.
            Перед изменением аккаунта вы увидите список совпадений и сможете отключить лишнее.
        </p>

        <div class="source-grid">
            {#each SOURCES as src (src.id)}
                <button
                    class="source-card"
                    class:active={selectedSource === src.id}
                    disabled={loadingSource || matching || importing}
                    onclick={() => { selectedSource = src.id; scriptCopied = false; errorMessage = ""; }}
                >
                    <span class="source-name">{src.label}</span>
                    <span class="source-badge">{src.badge}</span>
                </button>
            {/each}
        </div>

        <div class="import-panel">
            {#if currentSource.mode === "api"}
                <div class="panel-title">Прямой импорт из {currentSource.label}</div>
                <div class="api-row">
                    <input
                        class="import-input"
                        type="text"
                        bind:value={profileInput}
                        placeholder={currentSource.placeholder}
                        disabled={loadingSource || matching || importing}
                        onkeydown={(e) => { if (e.key === "Enter") handleFetchProfile(); }}
                    />
                    <button
                        class="primary-btn"
                        disabled={loadingSource || matching || importing || !profileInput.trim()}
                        onclick={handleFetchProfile}
                    >
                        {loadingSource ? "Загрузка..." : "Загрузить список"}
                    </button>
                </div>
                <div class="hint-line">Профиль должен быть открыт в настройках приватности {currentSource.label}. Можно также загрузить файл ниже.</div>
            {/if}

            {#if activeScript}
                <div class="panel-title">Экспорт из {activeScript.name} (1 минута)</div>
                <ol class="script-steps">
                    {#each activeScript.steps as step}
                        <li>{step}</li>
                    {/each}
                </ol>
                <div class="script-actions">
                    <button class="primary-btn" onclick={copyExportScript}>
                        {scriptCopied ? "Скопировано!" : "Скопировать скрипт для консоли"}
                    </button>
                    <button class="ghost-btn" onclick={() => { showScriptCode = !showScriptCode; }}>
                        {showScriptCode ? "Скрыть код" : "Показать код"}
                    </button>
                </div>
                {#if showScriptCode}
                    <textarea class="script-box" readonly value={activeScript.code}></textarea>
                {/if}
                {#if selectedSource === "lib"}
                    <div class="hint-line">
                        Совет: AnixartMet — клиент для аниме. Если загружаете закладки с MangaLib, будут найдены аниме-адаптации по названиям.
                    </div>
                {/if}
            {/if}

            <div
                class="drop-zone"
                class:drag-active={dragActive}
                role="button"
                tabindex="0"
                ondragover={(e) => { e.preventDefault(); dragActive = true; }}
                ondragleave={() => { dragActive = false; }}
                ondrop={handleDropFile}
                onclick={handlePickFile}
                onkeydown={(e) => { if (e.key === "Enter" || e.key === " ") handlePickFile(); }}
            >
                <span class="drop-title">Перетащите файл сюда или нажмите, чтобы выбрать</span>
                <span class="drop-hint">Поддерживаются: JSON (Shikimori / AnimeLib / MangaLib / AnimeGO / AniList), XML и XML.GZ (MAL), CSV, TXT</span>
            </div>

            <div class="paste-toggle-row">
                <button class="ghost-btn" onclick={() => { showPasteBox = !showPasteBox; }}>
                    {showPasteBox ? "Скрыть поле вставки" : "Или вставить список текстом / JSON"}
                </button>
                <label class="default-status-label">
                    Статус по умолчанию:
                    <select bind:value={defaultStatus} class="mini-select">
                        <option value={3}>Просмотрено</option>
                        <option value={1}>Смотрю</option>
                        <option value={2}>В планах</option>
                        <option value={4}>Отложено</option>
                        <option value={5}>Брошено</option>
                    </select>
                </label>
            </div>

            {#if showPasteBox}
                <textarea
                    class="paste-box"
                    bind:value={pastedText}
                    placeholder={"Примеры:\nВрата Штейна — Просмотрено — 10/10\nFrieren | Watching | 9\nТетрадь смерти"}
                ></textarea>
                <div class="paste-actions">
                    <button class="primary-btn" disabled={loadingSource || !pastedText.trim()} onclick={handleParsePasted}>
                        Разобрать текст
                    </button>
                </div>
            {/if}
        </div>

        {#if errorMessage}
            <div class="msg-box error">{errorMessage}</div>
        {/if}
        {#if statusMessage}
            <div class="msg-box info">{statusMessage}</div>
        {/if}

        {#if sourceItems.length > 0}
            <Separator />
            <div class="import-panel">
                <div class="panel-header-row">
                    <div class="panel-title">2. Что переносить ({filteredSourceCount} из {sourceItems.length})</div>
                    <span class="format-pill">{loadedFormat}</span>
                </div>

                <div class="status-pills">
                    {#each [1, 2, 3, 4, 5] as code}
                        <button
                            class="status-pill"
                            class:enabled={enabledStatuses[code]}
                            style="--st-color: {IMPORT_STATUS_META[code].color}"
                            disabled={matching || importing}
                            onclick={() => { enabledStatuses = { ...enabledStatuses, [code]: !enabledStatuses[code] }; }}
                        >
                            {IMPORT_STATUS_META[code].label} ({sourceItems.filter((x) => x.status === code).length})
                        </button>
                    {/each}
                </div>

                <div class="option-toggles">
                    <label class="check-row"><input type="checkbox" bind:checked={transferScores} disabled={matching || importing} /> Переносить оценки (шкала 10 → 5 звёзд)</label>
                    <label class="check-row"><input type="checkbox" bind:checked={transferFavorites} disabled={matching || importing} /> Добавлять «Любимое» в Избранное</label>
                    <label class="check-row"><input type="checkbox" bind:checked={skipExisting} disabled={matching || importing} /> Не перезаписывать тайтлы, которые уже есть в списке Anixart</label>
                </div>

                <div class="action-bar">
                    {#if !matching}
                        <button class="primary-btn" disabled={importing || !filteredSourceCount} onclick={handleMatchAll}>
                            Найти совпадения в Anixart ({filteredSourceCount})
                        </button>
                    {:else}
                        <button class="danger-btn" onclick={() => { cancelled = true; }}>Остановить поиск</button>
                    {/if}

                    {#if rows.length > 0 && !matching}
                        {#if !importing}
                            <button class="primary-btn green" disabled={!selectedRows.length} onclick={handleImportSelected}>
                                Импортировать выбранные ({selectedRows.length})
                            </button>
                        {:else}
                            <button class="danger-btn" onclick={() => { cancelled = true; }}>Остановить перенос</button>
                        {/if}
                    {/if}
                </div>

                {#if matching || importing || progressTotal > 0}
                    <div class="progress-wrap">
                        <div class="progress-meta">
                            <span>{progressLabel}</span>
                            <span>{progressDone} / {progressTotal}</span>
                        </div>
                        <div class="progress-track">
                            <div
                                class="progress-fill"
                                style="width: {progressTotal ? Math.round((progressDone / progressTotal) * 100) : 0}%"
                            ></div>
                        </div>
                    </div>
                {/if}
            </div>
        {/if}

        {#if rows.length > 0}
            <div class="import-panel">
                <div class="panel-header-row">
                    <div class="panel-title">3. Проверка совпадений</div>
                    <div class="bulk-btns">
                        <button class="mini-btn" disabled={matching || importing} onclick={() => setSelectionMode("exact")}>Точные</button>
                        <button class="mini-btn" disabled={matching || importing} onclick={() => setSelectionMode("all")}>Все найденные</button>
                        <button class="mini-btn" disabled={matching || importing} onclick={() => setSelectionMode("none")}>Снять</button>
                        {#if unmatchedCount > 0 || summary?.failed > 0}
                            <button class="mini-btn" onclick={handleSaveUnmatched}>Сохранить ненайденные (.txt)</button>
                        {/if}
                    </div>
                </div>

                <div class="match-list">
                    {#each rows as row (row.id)}
                        <label class="match-row" class:disabled={!row.release || (skipExisting && row.alreadyInList)}>
                            <input
                                type="checkbox"
                                checked={row.checked}
                                disabled={matching || importing || !row.release || (skipExisting && row.alreadyInList) || row.importResult === "ok"}
                                onchange={(e) => {
                                    const checked = e.currentTarget.checked;
                                    rows = rows.map((r) => (r.id === row.id ? { ...r, checked } : r));
                                }}
                            />
                            <div class="match-poster">
                                {#if row.release?.image}
                                    <img src={row.release.image} alt="" loading="lazy" />
                                {:else}
                                    <span>?</span>
                                {/if}
                            </div>
                            <div class="match-info">
                                <div class="match-source">
                                    <strong>{row.item.displayTitle}</strong>
                                    {#if row.item.titleEng || row.item.titleOrig}
                                        <span class="muted">({row.item.titleEng || row.item.titleOrig})</span>
                                    {/if}
                                    {#if row.item.year}<span class="muted">[{row.item.year}]</span>{/if}
                                    <span class="st-chip" style="--st-color: {IMPORT_STATUS_META[row.item.status]?.color}">
                                        {IMPORT_STATUS_META[row.item.status]?.label}
                                    </span>
                                    {#if row.item.favorite}<span class="fav-chip">♥</span>{/if}
                                    {#if transferScores && row.item.score5}<span class="score-chip">★ {row.item.score5}/5</span>{/if}
                                </div>
                                <div class="match-target">
                                    {#if row.release}
                                        → {row.release.title_ru || row.release.title_original}
                                        {#if row.release.year}<span class="muted">({row.release.year})</span>{/if}
                                    {:else}
                                        <span class="muted">Не найдено в Anixart</span>
                                    {/if}
                                </div>
                            </div>
                            <div class="match-status">
                                {#if row.importResult === "ok"}
                                    <span class="conf-pill ok">Перенесено</span>
                                {:else if row.importResult === "err"}
                                    <span class="conf-pill err">Ошибка</span>
                                {:else if skipExisting && row.alreadyInList}
                                    <span class="conf-pill muted">Уже есть</span>
                                {:else if row.confidence === "high"}
                                    <span class="conf-pill ok">Точно</span>
                                {:else if row.confidence === "medium"}
                                    <span class="conf-pill warn">Проверьте</span>
                                {:else}
                                    <span class="conf-pill muted">Нет</span>
                                {/if}
                            </div>
                        </label>
                    {/each}
                </div>
            </div>
        {/if}
    </div>
{/if}

<style>
    .import-page {
        padding: 40px 44px 60px 44px;
        gap: 16px;
        max-width: 980px;
    }

    .import-sub {
        margin: -8px 0 4px 0;
        color: var(--secondary-text-color);
        font-size: 13.5px;
        line-height: 1.5;
    }

    .source-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 10px;
    }

    .source-card {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 4px;
        padding: 12px 14px;
        border-radius: 14px;
        border: 1px solid var(--border-subtle, rgba(255, 255, 255, 0.08));
        background: var(--alt-background-color);
        color: var(--main-text-color);
        cursor: pointer;
        text-align: left;
        transition: border-color 0.16s ease, background-color 0.16s ease;
    }

    .source-card:hover:not(:disabled) {
        border-color: rgba(var(--accent-rgb), 0.45);
    }

    .source-card.active {
        background: var(--accent-soft, rgba(var(--accent-rgb), 0.14));
        border-color: rgba(var(--accent-rgb), 0.65);
    }

    .source-name {
        font-size: 14px;
        font-weight: 600;
    }

    .source-badge {
        font-size: 11px;
        color: var(--secondary-text-color);
    }

    .import-panel {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 18px;
        border-radius: 16px;
        background: var(--alt-background-color);
        border: 1px solid var(--border-subtle, rgba(255, 255, 255, 0.07));
    }

    .panel-title {
        font-size: 15px;
        font-weight: 600;
        color: var(--main-text-color);
    }

    .panel-header-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
    }

    .api-row {
        display: flex;
        gap: 10px;
    }

    .import-input {
        flex: 1;
        min-width: 0;
        height: 38px;
        padding: 0 14px;
        border-radius: 10px;
        border: 1px solid var(--border-subtle, rgba(255, 255, 255, 0.1));
        background: rgba(0, 0, 0, 0.25);
        color: var(--main-text-color);
        font-size: 13.5px;
        outline: none;
    }

    .import-input:focus {
        border-color: rgba(var(--accent-rgb), 0.7);
    }

    .primary-btn, .ghost-btn, .danger-btn, .mini-btn {
        height: 36px;
        padding: 0 16px;
        border-radius: 10px;
        border: 1px solid transparent;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        white-space: nowrap;
        transition: opacity 0.15s ease, background-color 0.15s ease;
    }

    .primary-btn {
        background: var(--accent-color, #ff3a6c);
        color: #fff;
    }

    .primary-btn.green {
        background: #16a34a;
    }

    .ghost-btn, .mini-btn {
        background: rgba(255, 255, 255, 0.06);
        border-color: rgba(255, 255, 255, 0.1);
        color: var(--main-text-color);
    }

    .mini-btn {
        height: 30px;
        padding: 0 11px;
        font-size: 12px;
    }

    .danger-btn {
        background: rgba(239, 68, 68, 0.2);
        border-color: rgba(239, 68, 68, 0.45);
        color: #fca5a5;
    }

    button:disabled {
        opacity: 0.48;
        cursor: not-allowed;
    }

    .script-steps {
        margin: 0;
        padding-left: 18px;
        color: var(--secondary-text-color);
        font-size: 13px;
        line-height: 1.55;
    }

    .script-actions, .paste-toggle-row, .action-bar, .bulk-btns {
        display: flex;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
    }

    .paste-toggle-row {
        justify-content: space-between;
    }

    .script-box, .paste-box {
        width: 100%;
        min-height: 120px;
        padding: 12px;
        border-radius: 10px;
        border: 1px solid rgba(255, 255, 255, 0.1);
        background: rgba(0, 0, 0, 0.35);
        color: var(--main-text-color);
        font-family: Consolas, monospace;
        font-size: 12px;
        resize: vertical;
        box-sizing: border-box;
    }

    .drop-zone {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 6px;
        padding: 22px 16px;
        border-radius: 14px;
        border: 1.5px dashed rgba(255, 255, 255, 0.18);
        background: rgba(255, 255, 255, 0.025);
        cursor: pointer;
        text-align: center;
        transition: border-color 0.15s ease, background-color 0.15s ease;
    }

    .drop-zone:hover, .drop-zone.drag-active {
        border-color: rgba(var(--accent-rgb), 0.75);
        background: rgba(var(--accent-rgb), 0.08);
    }

    .drop-title {
        font-size: 14px;
        font-weight: 600;
        color: var(--main-text-color);
    }

    .drop-hint, .hint-line {
        font-size: 12px;
        color: var(--secondary-text-color);
    }

    .default-status-label {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 12.5px;
        color: var(--secondary-text-color);
    }

    .mini-select {
        height: 32px;
        padding: 0 10px;
        border-radius: 8px;
        border: 1px solid rgba(255, 255, 255, 0.12);
        background: rgba(0, 0, 0, 0.35);
        color: var(--main-text-color);
        font-size: 12.5px;
    }

    .msg-box {
        padding: 11px 14px;
        border-radius: 12px;
        font-size: 13px;
    }

    .msg-box.error {
        background: rgba(239, 68, 68, 0.14);
        border: 1px solid rgba(239, 68, 68, 0.38);
        color: #fecaca;
    }

    .msg-box.info {
        background: rgba(34, 197, 94, 0.12);
        border: 1px solid rgba(34, 197, 94, 0.32);
        color: #bbf7d0;
    }

    .format-pill {
        padding: 4px 10px;
        border-radius: 999px;
        background: rgba(var(--accent-rgb), 0.16);
        color: var(--main-text-color);
        font-size: 11.5px;
        font-weight: 600;
    }

    .status-pills {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
    }

    .status-pill {
        padding: 6px 12px;
        border-radius: 999px;
        border: 1px solid rgba(255, 255, 255, 0.12);
        background: rgba(255, 255, 255, 0.04);
        color: var(--secondary-text-color);
        font-size: 12.5px;
        cursor: pointer;
    }

    .status-pill.enabled {
        border-color: var(--st-color);
        background: color-mix(in srgb, var(--st-color) 18%, transparent);
        color: #fff;
    }

    .option-toggles {
        display: flex;
        flex-direction: column;
        gap: 7px;
    }

    .check-row {
        display: flex;
        align-items: center;
        gap: 9px;
        font-size: 13px;
        color: var(--main-text-color);
        cursor: pointer;
    }

    .progress-wrap {
        display: flex;
        flex-direction: column;
        gap: 6px;
    }

    .progress-meta {
        display: flex;
        justify-content: space-between;
        font-size: 12px;
        color: var(--secondary-text-color);
    }

    .progress-track {
        height: 7px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.08);
        overflow: hidden;
    }

    .progress-fill {
        height: 100%;
        border-radius: 999px;
        background: var(--accent-color, #ff3a6c);
        transition: width 0.15s ease;
    }

    .match-list {
        display: flex;
        flex-direction: column;
        gap: 6px;
        max-height: 460px;
        overflow-y: auto;
        padding-right: 4px;
    }

    .match-row {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 10px;
        border-radius: 12px;
        background: rgba(255, 255, 255, 0.03);
        border: 1px solid rgba(255, 255, 255, 0.05);
        cursor: pointer;
    }

    .match-row.disabled {
        opacity: 0.6;
    }

    .match-poster {
        width: 34px;
        height: 48px;
        border-radius: 6px;
        overflow: hidden;
        background: rgba(255, 255, 255, 0.06);
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        color: var(--secondary-text-color);
        font-size: 14px;
    }

    .match-poster img {
        width: 100%;
        height: 100%;
        object-fit: cover;
    }

    .match-info {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 3px;
    }

    .match-source, .match-target {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
        font-size: 12.5px;
    }

    .match-target {
        color: var(--secondary-text-color);
    }

    .muted {
        color: var(--secondary-text-color);
    }

    .st-chip, .score-chip, .fav-chip {
        padding: 1px 7px;
        border-radius: 999px;
        font-size: 10.5px;
        font-weight: 600;
    }

    .st-chip {
        background: color-mix(in srgb, var(--st-color) 20%, transparent);
        color: #fff;
    }

    .score-chip {
        background: rgba(250, 204, 21, 0.16);
        color: #fde047;
    }

    .fav-chip {
        background: rgba(244, 63, 94, 0.2);
        color: #fda4af;
    }

    .conf-pill {
        padding: 3px 9px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 600;
        white-space: nowrap;
    }

    .conf-pill.ok {
        background: rgba(34, 197, 94, 0.18);
        color: #86efac;
    }

    .conf-pill.warn {
        background: rgba(245, 158, 11, 0.2);
        color: #fcd34d;
    }

    .conf-pill.err {
        background: rgba(239, 68, 68, 0.2);
        color: #fca5a5;
    }

    .conf-pill.muted {
        background: rgba(255, 255, 255, 0.08);
        color: var(--secondary-text-color);
    }
</style>
