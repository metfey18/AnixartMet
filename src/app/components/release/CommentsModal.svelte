<script>
    import AuthPlaceholder from "../../pages/AuthPlaceholder.svelte";
    import CommentItem from "../elements/CommentItem.svelte";
    import NotAvaliable from "../../pages/NotAvaliable.svelte";
    import Preloader from "../gui/Preloader.svelte";
    import { createEventDispatcher, onMount, onDestroy } from "svelte";

    const dispatch = createEventDispatcher();

    export let args;
    export let showed;
    dispatch("setTitle", "Комментарии");

    let comments = [];
    const seenIds = new Set();
    let page = 0;
    let totalPages = null;
    let hasMore = true;
    let initialLoading = true;
    let loadingMore = false;
    let loadError = "";
    let destroyed = false;
    let scrollRaf = null;

    function appendUnique(items) {
        if (!Array.isArray(items) || items.length === 0) return 0;
        const fresh = [];
        for (const item of items) {
            if (!item || item.parent_comment_id !== null) continue;
            if (seenIds.has(item.id)) continue;
            seenIds.add(item.id);
            fresh.push(item);
        }
        if (fresh.length > 0) {
            comments = [...comments, ...fresh];
        }
        return fresh.length;
    }

    async function loadPage(targetPage) {
        if (destroyed || loadingMore) return;
        loadingMore = true;
        loadError = "";
        try {
            const data = await anixApi.releaseComment.all(args.id, targetPage, 0);
            if (destroyed) return;
            const rawList = Array.isArray(data?.content) ? data.content : [];
            if (Number.isInteger(data?.total_page_count)) {
                totalPages = data.total_page_count;
            }
            const added = appendUnique(rawList);
            page = targetPage;

            if (rawList.length === 0 || (totalPages !== null && targetPage + 1 >= totalPages)) {
                hasMore = false;
            } else if (added === 0 && rawList.length > 0 && targetPage > 0) {
                hasMore = false;
            }
        } catch {
            if (!destroyed) {
                loadError = "Не удалось загрузить комментарии";
            }
        } finally {
            if (!destroyed) {
                initialLoading = false;
                loadingMore = false;
            }
        }
    }

    function checkScroll(el) {
        if (!el || !hasMore || loadingMore || loadError || initialLoading) return;
        const remaining = el.scrollHeight - (el.scrollTop + el.clientHeight);
        if (remaining <= 650) {
            loadPage(page + 1);
        }
    }

    function scrollEvent(e) {
        const el = e.currentTarget;
        if (scrollRaf !== null) return;
        scrollRaf = requestAnimationFrame(() => {
            scrollRaf = null;
            checkScroll(el);
        });
    }

    onMount(() => {
        loadPage(0);
    });

    onDestroy(() => {
        destroyed = true;
        if (scrollRaf !== null) {
            cancelAnimationFrame(scrollRaf);
            scrollRaf = null;
        }
    });
</script>

{#if showed}
    <div class="modal-title">Комментарии</div>
    {#if initialLoading}
        <div class="center">
            <Preloader />
        </div>
    {:else if comments.length === 0 && loadError}
        <div class="center flex-column state-box">
            <span>{loadError}</span>
            <button type="button" class="retry-btn" onclick={() => { initialLoading = true; loadPage(0); }}>
                Повторить
            </button>
        </div>
    {:else if comments.length === 0}
        <div class="center state-box">Комментариев пока нет</div>
    {:else}
        <div class="modal-content comments-scroller" onscroll={scrollEvent}>
            {#each comments as d (d.id)}
                <CommentItem
                    comment={d}
                    on:showAuthModal={() => dispatch("updateComponent", AuthPlaceholder)}
                    on:notAvaliable={() => dispatch("updateComponent", NotAvaliable)}
                />
            {/each}

            {#if loadingMore}
                <div class="comments-footer">Загрузка…</div>
            {:else if loadError}
                <div class="comments-footer">
                    <span>{loadError}</span>
                    <button type="button" class="retry-btn" onclick={() => loadPage(page + 1)}>
                        Повторить
                    </button>
                </div>
            {:else if !hasMore}
                <div class="comments-footer done">Все комментарии загружены</div>
            {/if}
        </div>
    {/if}
{/if}

<style>
    .center {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        height: 100%;
    }

    .comments-scroller {
        overflow-anchor: auto;
        will-change: scroll-position;
        contain: layout style;
    }

    .state-box {
        gap: 10px;
        color: var(--secondary-text-color);
        font-size: 14px;
    }

    .comments-footer {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
        padding: 14px 0 18px;
        color: var(--secondary-text-color);
        font-size: 13px;
        font-weight: 600;
    }

    .comments-footer.done {
        color: var(--third-text-color);
        font-weight: 500;
    }

    .retry-btn {
        padding: 5px 12px;
        border-radius: 8px;
        border: 1px solid rgba(var(--accent-rgb), 0.45);
        background: rgba(var(--accent-rgb), 0.16);
        color: var(--accent-soft-hex);
        font-size: 12.5px;
        font-weight: 700;
        cursor: pointer;
    }

    .retry-btn:hover {
        background: rgba(var(--accent-rgb), 0.28);
        color: #fff;
    }
</style>
