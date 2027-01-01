<script>
    import { createEventDispatcher, onMount, onDestroy } from "svelte";
    import CloseIcon from "../../icons/close.svg";
    import Icon from "../elements/Icon.svelte";

    export let showed = true;
    export let config = {};

    const dispatch = createEventDispatcher();
    const MAX_GENRES = 20;

    const SORT_OPTIONS = [
        { value: 0, label: "По обновлению (новые)" },
        { value: 1, label: "По рейтингу (высокий)" },
        { value: 2, label: "По году выхода (новые)" },
        { value: 3, label: "По популярности" },
        { value: 4, label: "По обновлению (старые)" },
        { value: 5, label: "По рейтингу (низкий)" },
        { value: 6, label: "По году выхода (старые)" },
        { value: 7, label: "По популярности (редкие)" },
    ];

    const CATEGORY_OPTIONS = [
        { value: "", label: "Все" },
        { value: "1", label: "Сериал" },
        { value: "2", label: "Фильм" },
        { value: "3", label: "OVA" },
        { value: "6", label: "Спецвыпуск" },
    ];

    const STATUS_OPTIONS = [
        { value: "", label: "Любой" },
        { value: "2", label: "Онгоинги" },
        { value: "1", label: "Завершенные" },
        { value: "3", label: "Анонсы" },
    ];

    const COUNTRY_OPTIONS = [
        { value: "", label: "Любая" },
        { value: "Япония", label: "Япония (Аниме)" },
        { value: "Китай", label: "Китай" },
        { value: "Южная Корея", label: "Южная Корея" },
    ];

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

    let sort = Number(config?.sort ?? 0);
    let categoryId = config?.category_id != null ? String(config.category_id) : "";
    let statusId = config?.status_id != null ? String(config.status_id) : "";
    let country = config?.country || "";
    let startYear = config?.start_year != null ? String(config.start_year) : "";
    let endYear = config?.end_year != null ? String(config.end_year) : "";
    let genres = Array.isArray(config?.genres) ? [...config.genres] : [];
    let genresMode = Number(config?.genres_mode ?? 1);
    let genreSearch = "";

    $: filteredGenres = (() => {
        const q = genreSearch.trim().toLowerCase();
        return q ? ALL_GENRES.filter((g) => g.includes(q)) : ALL_GENRES;
    })();

    function toggleGenre(g) {
        if (genres.includes(g)) {
            genres = genres.filter((x) => x !== g);
        } else if (genres.length < MAX_GENRES) {
            genres = [...genres, g];
        }
    }

    function resetFilters() {
        sort = 0;
        categoryId = "";
        statusId = "";
        country = "";
        startYear = "";
        endYear = "";
        genres = [];
        genresMode = 1;
        genreSearch = "";
    }

    function save() {
        const parseYear = (raw) => {
            const n = Number(String(raw).trim());
            return Number.isInteger(n) && n >= 1950 && n <= 2035 ? n : null;
        };
        dispatch("save", {
            sort: Number.isInteger(Number(sort)) ? Number(sort) : 0,
            category_id: categoryId !== "" ? Number(categoryId) : null,
            status_id: statusId !== "" ? Number(statusId) : null,
            country: country || null,
            start_year: parseYear(startYear),
            end_year: parseYear(endYear),
            genres,
            genres_mode: [0, 1, 2].includes(genresMode) ? genresMode : 1,
        });
    }

    function close() {
        dispatch("closeModal");
    }

    function onKeyDown(e) {
        if (e.key === "Escape") close();
    }

    onMount(() => window.addEventListener("keydown", onKeyDown));
    onDestroy(() => window.removeEventListener("keydown", onKeyDown));
</script>

{#if showed}
    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
    <div class="mt-backdrop" onclick={close}>
        <div class="mt-modal flex-column" onclick={(e) => e.stopPropagation()}>
            <div class="mt-header flex-row">
                <div class="flex-column" style="gap:2px;">
                    <span class="mt-title">Настройка «Моей вкладки»</span>
                    <span class="mt-sub">Выбери фильтры для главной страницы — сохранятся автоматически</span>
                </div>
                <button class="mt-close" onclick={close} aria-label="Закрыть">
                    <Icon src={CloseIcon} varColor="--main-text-color" size={{ width: 15, height: 15 }} />
                </button>
            </div>

            <div class="mt-body flex-column">
                <div class="mt-grid">
                    <label class="mt-field flex-column">
                        <span class="mt-label">Сортировка</span>
                        <select class="mt-select" bind:value={sort}>
                            {#each SORT_OPTIONS as opt}
                                <option value={opt.value}>{opt.label}</option>
                            {/each}
                        </select>
                    </label>
                    <label class="mt-field flex-column">
                        <span class="mt-label">Категория</span>
                        <select class="mt-select" bind:value={categoryId}>
                            {#each CATEGORY_OPTIONS as opt}
                                <option value={opt.value}>{opt.label}</option>
                            {/each}
                        </select>
                    </label>
                    <label class="mt-field flex-column">
                        <span class="mt-label">Статус</span>
                        <select class="mt-select" bind:value={statusId}>
                            {#each STATUS_OPTIONS as opt}
                                <option value={opt.value}>{opt.label}</option>
                            {/each}
                        </select>
                    </label>
                    <label class="mt-field flex-column">
                        <span class="mt-label">Страна</span>
                        <select class="mt-select" bind:value={country}>
                            {#each COUNTRY_OPTIONS as opt}
                                <option value={opt.value}>{opt.label}</option>
                            {/each}
                        </select>
                    </label>
                    <label class="mt-field flex-column">
                        <span class="mt-label">Год от</span>
                        <input class="mt-input" type="number" min="1950" max="2035" placeholder="2020" bind:value={startYear} />
                    </label>
                    <label class="mt-field flex-column">
                        <span class="mt-label">Год до</span>
                        <input class="mt-input" type="number" min="1950" max="2035" placeholder="2026" bind:value={endYear} />
                    </label>
                </div>

                <div class="mt-genres-head flex-row">
                    <span class="mt-label">Жанры ({genres.length}/{MAX_GENRES})</span>
                    <div class="mt-mode-pills flex-row">
                        <button type="button" class="mt-mode-btn" class:active={genresMode === 1} onclick={() => (genresMode = 1)}>Любой из</button>
                        <button type="button" class="mt-mode-btn" class:active={genresMode === 0} onclick={() => (genresMode = 0)}>Все</button>
                        <button type="button" class="mt-mode-btn" class:active={genresMode === 2} onclick={() => (genresMode = 2)}>Исключить</button>
                    </div>
                </div>

                <input class="mt-input" type="text" placeholder="Поиск жанра..." bind:value={genreSearch} />

                <div class="mt-genres-list">
                    {#each filteredGenres as g (g)}
                        {@const selected = genres.includes(g)}
                        <button
                            type="button"
                            class="mt-genre-chip"
                            class:selected={selected}
                            class:excluded={selected && genresMode === 2}
                            onclick={() => toggleGenre(g)}
                        >
                            {g}
                        </button>
                    {/each}
                </div>
            </div>

            <div class="mt-footer flex-row">
                <button type="button" class="mt-btn mt-btn-ghost" onclick={resetFilters}>Сбросить</button>
                <div class="flex-row" style="gap:8px;">
                    <button type="button" class="mt-btn mt-btn-ghost" onclick={close}>Отмена</button>
                    <button type="button" class="mt-btn mt-btn-primary" onclick={save}>Сохранить и открыть</button>
                </div>
            </div>
        </div>
    </div>
{/if}

<style>
    .mt-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(6, 6, 10, 0.72);
        backdrop-filter: blur(8px);
        z-index: 60;
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .mt-modal {
        width: 660px;
        max-width: calc(100vw - 48px);
        max-height: calc(100vh - 64px);
        background: linear-gradient(180deg, rgba(22, 21, 31, 0.98), rgba(13, 13, 18, 0.99));
        border: 1px solid rgba(255, 255, 255, 0.11);
        border-radius: 18px;
        padding: 20px 22px;
        box-sizing: border-box;
        gap: 14px;
        color: #f4f2f8;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65);
    }

    .mt-header {
        justify-content: space-between;
        align-items: center;
    }

    .mt-title {
        font-size: 18px;
        font-weight: 800;
    }

    .mt-sub {
        font-size: 12.5px;
        color: rgba(206, 202, 222, 0.68);
    }

    .mt-close {
        width: 32px;
        height: 32px;
        border-radius: 9px;
        background: rgba(255, 255, 255, 0.07);
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .mt-close:hover {
        background: rgba(var(--accent-rgb), 0.25);
    }

    .mt-body {
        gap: 11px;
        overflow-y: auto;
        min-height: 0;
        padding-right: 4px;
    }

    .mt-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 10px;
    }

    .mt-field {
        gap: 5px;
    }

    .mt-label {
        font-size: 11px;
        font-weight: 700;
        color: rgba(186, 182, 204, 0.78);
        text-transform: uppercase;
        letter-spacing: 0.05em;
    }

    .mt-select,
    .mt-input {
        height: 36px;
        border-radius: 9px;
        border: 1px solid rgba(255, 255, 255, 0.11);
        background: rgba(8, 8, 13, 0.65);
        color: #f4f2f8;
        padding: 0 10px;
        font-size: 13px;
        box-sizing: border-box;
    }

    .mt-select option {
        background: #14141c;
        color: #f4f2f8;
    }

    .mt-select:focus,
    .mt-input:focus {
        outline: none;
        border-color: rgba(var(--accent-rgb), 0.6);
    }

    .mt-genres-head {
        justify-content: space-between;
        align-items: center;
        margin-top: 2px;
    }

    .mt-mode-pills {
        gap: 4px;
        background: rgba(8, 8, 13, 0.6);
        padding: 3px;
        border-radius: 9px;
        border: 1px solid rgba(255, 255, 255, 0.08);
    }

    .mt-mode-btn {
        font-size: 11.5px;
        font-weight: 600;
        padding: 4px 9px;
        border-radius: 7px;
        color: rgba(214, 210, 228, 0.72);
    }

    .mt-mode-btn.active {
        background: rgba(var(--accent-rgb), 0.28);
        color: #fff;
    }

    .mt-genres-list {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        max-height: 170px;
        overflow-y: auto;
        padding: 6px;
        border-radius: 11px;
        background: rgba(8, 8, 13, 0.45);
        border: 1px solid rgba(255, 255, 255, 0.07);
    }

    .mt-genre-chip {
        padding: 4px 10px;
        border-radius: 99px;
        font-size: 12px;
        font-weight: 500;
        background: rgba(255, 255, 255, 0.06);
        border: 1px solid rgba(255, 255, 255, 0.08);
        color: rgba(232, 228, 244, 0.85);
        cursor: pointer;
    }

    .mt-genre-chip:hover {
        background: rgba(255, 255, 255, 0.12);
    }

    .mt-genre-chip.selected {
        background: rgba(var(--accent-rgb), 0.26);
        border-color: rgba(var(--accent-rgb), 0.55);
        color: #fff;
        font-weight: 600;
    }

    .mt-genre-chip.excluded {
        background: rgba(220, 40, 60, 0.28);
        border-color: rgba(255, 90, 110, 0.6);
        text-decoration: line-through;
    }

    .mt-footer {
        justify-content: space-between;
        align-items: center;
        padding-top: 4px;
    }

    .mt-btn {
        height: 38px;
        padding: 0 16px;
        border-radius: 10px;
        font-size: 13.5px;
        font-weight: 700;
        cursor: pointer;
    }

    .mt-btn-ghost {
        background: rgba(255, 255, 255, 0.07);
        border: 1px solid rgba(255, 255, 255, 0.1);
        color: #e6e3f0;
    }

    .mt-btn-ghost:hover {
        background: rgba(255, 255, 255, 0.13);
    }

    .mt-btn-primary {
        background: linear-gradient(135deg, var(--accent-color), var(--accent-hover));
        color: #fff;
        box-shadow: 0 6px 18px rgba(var(--accent-rgb), 0.28);
    }

    .mt-btn-primary:hover {
        filter: brightness(1.08);
    }
</style>
