<script>
    import Preloader from "../components/gui/Preloader.svelte";
    import ProfileAvatar from "../components/profile/ProfileAvatar.svelte";
    import Reputation from "../components/profile/Reputation.svelte";
    import Lottie from "../components/elements/LazyLottie.svelte";
    import BaseAltButton from "../components/buttons/BaseAltButton.svelte";
    import AuthPlaceholder from "./AuthPlaceholder.svelte";
    import MetaInfo from "../components/gui/MetaInfo.svelte";
    import { notificationCount } from "../components/stores/notificationCount";
    import { onMount, onDestroy } from "svelte";

    let loading = true;
    let loadError = "";
    let feedback = "";
    let feedbackType = "info"; // info | ok | err
    let feedbackTimer = null;

    let incoming = [];
    let outgoing = [];
    let friends = [];
    const seenFriendIds = new Set();
    let page = 0;
    let totalPages = 1;
    let loadingMore = false;
    let hasMore = false;
    let busyIds = new Set();

    // Invite / Search profiles
    let searchQuery = "";
    let searching = false;
    let searchResults = [];
    let searchDone = false;

    // Recommendations
    let showRecs = false;
    let recsLoading = false;
    let recs = [];

    let destroyed = false;

    function showToast(text, type = "info") {
        feedback = text;
        feedbackType = type;
        clearTimeout(feedbackTimer);
        feedbackTimer = setTimeout(() => (feedback = ""), 4000);
    }

    function sendErrorText(code) {
        switch (code) {
            case 2: return "Заявка принята — теперь вы друзья!";
            case 3: return "Заявка в друзья отправлена!";
            case 4: return "Пользователь у вас в чёрном списке";
            case 5: return "Вы заблокированы этим пользователем";
            case 6: return "Достигнут лимит друзей в вашем профиле";
            case 7: return "У пользователя достигнут лимит друзей";
            case 8: return "Пользователь закрыл приём заявок в друзья";
            case 9: return "Достигнут лимит отправленных заявок";
            default: return `Не удалось выполнить действие (код ${code ?? "?"})`;
        }
    }

    function setBusy(id, on) {
        const next = new Set(busyIds);
        if (on) next.add(id);
        else next.delete(id);
        busyIds = next;
    }

    async function refreshNotifications() {
        try {
            const x = await anixApi.notification.count();
            if (x?.code === 0) notificationCount.set(x.count);
        } catch {}
    }

    async function loadInitial() {
        if (!anixSession) return;
        loading = true;
        loadError = "";
        seenFriendIds.clear();
        page = 0;
        try {
            const [friendsRes, inRes, outRes] = await Promise.all([
                anixApi.profileFriends.get(anixSession.id, 0),
                anixApi.profileFriends.requestsLast("in", 20),
                anixApi.profileFriends.requestsLast("out", 20),
            ]);
            if (destroyed) return;
            incoming = Array.isArray(inRes?.content) ? inRes.content : [];
            outgoing = Array.isArray(outRes?.content) ? outRes.content : [];
            const list = Array.isArray(friendsRes?.content) ? friendsRes.content : [];
            friends = [];
            for (const f of list) {
                if (f && !seenFriendIds.has(f.id)) {
                    seenFriendIds.add(f.id);
                    friends.push(f);
                }
            }
            const tp = Number(friendsRes?.total_page_count);
            totalPages = Number.isInteger(tp) && tp > 0 ? tp : Math.max(1, Math.ceil((friendsRes?.total_count || list.length) / 25));
            hasMore = page + 1 < totalPages && list.length > 0;
        } catch {
            if (!destroyed) loadError = "Не удалось загрузить список друзей";
        } finally {
            if (!destroyed) loading = false;
        }
    }

    async function loadMoreFriends() {
        if (!anixSession || loadingMore || !hasMore || destroyed) return;
        loadingMore = true;
        try {
            const nextPage = page + 1;
            const res = await anixApi.profileFriends.get(anixSession.id, nextPage);
            if (destroyed) return;
            const list = Array.isArray(res?.content) ? res.content : [];
            const fresh = [];
            for (const f of list) {
                if (f && !seenFriendIds.has(f.id)) {
                    seenFriendIds.add(f.id);
                    fresh.push(f);
                }
            }
            if (fresh.length > 0) friends = [...friends, ...fresh];
            page = nextPage;
            const tp = Number(res?.total_page_count);
            if (Number.isInteger(tp) && tp > 0) totalPages = tp;
            hasMore = list.length > 0 && page + 1 < totalPages;
        } catch {
            hasMore = false;
        } finally {
            if (!destroyed) loadingMore = false;
        }
    }

    async function acceptRequest(p) {
        if (!p?.id || busyIds.has(p.id)) return;
        setBusy(p.id, true);
        try {
            const res = await anixApi.profileFriends.send(p.id);
            if (res?.code === 0 || res?.code === 2) {
                incoming = incoming.filter((x) => x.id !== p.id);
                if (!seenFriendIds.has(p.id)) {
                    seenFriendIds.add(p.id);
                    friends = [{ ...p, friend_status: 2 }, ...friends];
                }
                showToast(`${p.login} добавлен(а) в друзья!`, "ok");
                refreshNotifications();
            } else {
                showToast(sendErrorText(res?.code), "err");
            }
        } catch {
            showToast("Ошибка сети при принятии заявки", "err");
        } finally {
            setBusy(p.id, false);
        }
    }

    async function hideRequest(p) {
        if (!p?.id || busyIds.has(p.id)) return;
        setBusy(p.id, true);
        try {
            const res = await anixApi.profileFriends.hide(p.id);
            if (res?.code === 0) {
                incoming = incoming.filter((x) => x.id !== p.id);
                showToast(`Заявка от ${p.login} отклонена`, "info");
                refreshNotifications();
            } else {
                showToast("Не удалось отклонить заявку", "err");
            }
        } catch {
            showToast("Ошибка сети при отклонении заявки", "err");
        } finally {
            setBusy(p.id, false);
        }
    }

    async function cancelOutgoing(p) {
        if (!p?.id || busyIds.has(p.id)) return;
        setBusy(p.id, true);
        try {
            const res = await anixApi.profileFriends.remove(p.id);
            if (res?.code === 0 || res?.code === 2 || res?.code === 3) {
                outgoing = outgoing.filter((x) => x.id !== p.id);
                searchResults = searchResults.map((x) => (x.id === p.id ? { ...x, friend_status: null } : x));
                showToast(`Заявка к ${p.login} отменена`, "info");
            } else {
                showToast("Не удалось отменить заявку", "err");
            }
        } catch {
            showToast("Ошибка сети при отмене заявки", "err");
        } finally {
            setBusy(p.id, false);
        }
    }

    async function removeFriend(p) {
        if (!p?.id || busyIds.has(p.id)) return;
        setBusy(p.id, true);
        try {
            const res = await anixApi.profileFriends.remove(p.id);
            if (res?.code === 0 || res?.code === 2 || res?.code === 3) {
                friends = friends.filter((x) => x.id !== p.id);
                seenFriendIds.delete(p.id);
                searchResults = searchResults.map((x) => (x.id === p.id ? { ...x, friend_status: null } : x));
                showToast(`${p.login} удалён(а) из друзей`, "info");
            } else {
                showToast("Не удалось удалить из друзей", "err");
            }
        } catch {
            showToast("Ошибка сети при удалении друга", "err");
        } finally {
            setBusy(p.id, false);
        }
    }

    async function sendInvite(p) {
        if (!p?.id || busyIds.has(p.id)) return;
        setBusy(p.id, true);
        try {
            const res = await anixApi.profileFriends.send(p.id);
            if (res?.code === 0 || res?.code === 2 || res?.code === 3) {
                const st = res?.friend_status ?? (res?.code === 2 ? 2 : 0);
                searchResults = searchResults.map((x) => (x.id === p.id ? { ...x, friend_status: st } : x));
                recs = recs.map((x) => (x.id === p.id ? { ...x, friend_status: st } : x));
                if (st === 2) {
                    incoming = incoming.filter((x) => x.id !== p.id);
                    if (!seenFriendIds.has(p.id)) {
                        seenFriendIds.add(p.id);
                        friends = [{ ...p, friend_status: 2 }, ...friends];
                    }
                    showToast(`${p.login} теперь у вас в друзьях!`, "ok");
                } else {
                    if (!outgoing.some((x) => x.id === p.id)) {
                        outgoing = [{ ...p, friend_status: 0 }, ...outgoing];
                    }
                    showToast(`Приглашение отправлено ${p.login}!`, "ok");
                }
            } else {
                showToast(sendErrorText(res?.code), "err");
            }
        } catch {
            showToast("Ошибка сети при отправке заявки", "err");
        } finally {
            setBusy(p.id, false);
        }
    }

    async function runSearch(e) {
        e?.preventDefault();
        const q = searchQuery.trim();
        if (!q || searching) return;
        searching = true;
        searchDone = false;
        try {
            const res = await anixApi.search.profiles({ query: q }, 0);
            const list = Array.isArray(res?.content) ? res.content : [];
            searchResults = list.filter((p) => p && p.id !== anixSession?.id);
            searchDone = true;
        } catch {
            showToast("Не удалось выполнить поиск профилей", "err");
        } finally {
            searching = false;
        }
    }

    async function toggleRecs() {
        showRecs = !showRecs;
        if (!showRecs || recs.length > 0 || recsLoading) return;
        recsLoading = true;
        try {
            const res = await anixApi.profileFriends.recommendations();
            recs = (Array.isArray(res?.content) ? res.content : []).filter((p) => p && p.id !== anixSession?.id);
        } catch {
            showToast("Не удалось загрузить рекомендации", "err");
        } finally {
            recsLoading = false;
        }
    }

    function clearSearch() {
        searchQuery = "";
        searchResults = [];
        searchDone = false;
    }

    setViewportScrollEvent((e) => {
        const el = e?.currentTarget || e?.srcElement;
        if (!el || !anixSession || loadingMore || !hasMore) return;
        if (el.scrollHeight - (el.scrollTop + el.clientHeight) <= 700) {
            loadMoreFriends();
        }
    });

    onMount(() => {
        if (anixSession) loadInitial();
    });

    onDestroy(() => {
        destroyed = true;
        clearTimeout(feedbackTimer);
    });
</script>

{#snippet friendRow(p, mode)}
    {@const isBusy = busyIds.has(p.id)}
    <div
        class="friend flex-row"
        role="button"
        tabindex="0"
        onclick={() => updateViewportComponent(9, p.id)}
        onkeydown={(e) => { if (e.key === "Enter") updateViewportComponent(9, p.id); }}
    >
        <div class="friends-main flex-row">
            <ProfileAvatar
                src={p.avatar}
                alt={p.login}
                size={{ width: 64, height: 64 }}
                isOnline={Boolean(p.is_online)}
                outlineWidth={3}
            />
            <div class="friend-info flex-column">
                <div class="friend-name flex-row">
                    <span class="friend-username">{p.login}</span>
                    {#if p.badge?.image_url}
                        {#if p.badge.image_url.endsWith(".json")}
                            <div class="lottie-badge">
                                <Lottie path={p.badge.image_url} autoplay={true} width={20} height={20} />
                            </div>
                        {:else}
                            <img
                                class="friend-badge"
                                height="20"
                                width="20"
                                loading="lazy"
                                decoding="async"
                                src={p.badge.image_url}
                                alt={p.badge.name || ""}
                            />
                        {/if}
                    {/if}
                    {#if p.rating_score != null}
                        <Reputation score={p.rating_score} size={{ width: 22, height: 18 }} fontSize={11} />
                    {/if}
                </div>
                <div class="friend-meta flex-row">
                    <span class="status-pill" class:online={Boolean(p.is_online)}>
                        {p.is_online ? "В сети" : "Не в сети"}
                    </span>
                    {#if p.friend_count != null}
                        <span class="friends-count">
                            {p.friend_count} {utils.getNumericWord(p.friend_count, ['друг', 'друга', 'друзей'])}
                        </span>
                    {/if}
                </div>
                {#if p.status}
                    <span class="friend-status">{p.status}</span>
                {/if}
            </div>
        </div>
        <div class="friend-buttons flex-row">
            {#if mode === "in"}
                <BaseAltButton
                    btnType="primary"
                    text={isBusy ? "..." : "Принять"}
                    btnWidth="112px"
                    btnHeight="34px"
                    font={{ weight: 600, size: 13 }}
                    onClickCallback={(e) => {
                        e.stopPropagation();
                        acceptRequest(p);
                    }}
                />
                <BaseAltButton
                    btnType="secondary"
                    text="Отклонить"
                    btnWidth="112px"
                    btnHeight="34px"
                    font={{ weight: 500, size: 13 }}
                    onClickCallback={(e) => {
                        e.stopPropagation();
                        hideRequest(p);
                    }}
                />
            {:else if mode === "out"}
                <BaseAltButton
                    btnType="secondary"
                    text={isBusy ? "..." : "Отменить"}
                    btnWidth="118px"
                    btnHeight="34px"
                    font={{ weight: 500, size: 13 }}
                    onClickCallback={(e) => {
                        e.stopPropagation();
                        cancelOutgoing(p);
                    }}
                />
            {:else if mode === "search"}
                {#if p.friend_status === 2}
                    <span class="rel-badge ok">В друзьях ✓</span>
                {:else if p.friend_status === 0}
                    <BaseAltButton
                        btnType="secondary"
                        text={isBusy ? "..." : "Отменить"}
                        btnWidth="118px"
                        btnHeight="34px"
                        font={{ weight: 500, size: 13 }}
                        onClickCallback={(e) => {
                            e.stopPropagation();
                            cancelOutgoing(p);
                        }}
                    />
                {:else if p.friend_status === 1}
                    <BaseAltButton
                        btnType="primary"
                        text={isBusy ? "..." : "Принять"}
                        btnWidth="112px"
                        btnHeight="34px"
                        font={{ weight: 600, size: 13 }}
                        onClickCallback={(e) => {
                            e.stopPropagation();
                            acceptRequest(p);
                        }}
                    />
                {:else}
                    <BaseAltButton
                        btnType="primary"
                        text={isBusy ? "..." : "+ Добавить"}
                        btnWidth="122px"
                        btnHeight="34px"
                        font={{ weight: 600, size: 13 }}
                        onClickCallback={(e) => {
                            e.stopPropagation();
                            sendInvite(p);
                        }}
                    />
                {/if}
            {:else}
                <BaseAltButton
                    btnType="secondary"
                    text={isBusy ? "..." : "Удалить"}
                    btnWidth="106px"
                    btnHeight="34px"
                    font={{ weight: 500, size: 13 }}
                    onClickCallback={(e) => {
                        e.stopPropagation();
                        removeFriend(p);
                    }}
                />
            {/if}
        </div>
    </div>
{/snippet}

<MetaInfo subTitle="Друзья" />

{#if anixSession}
    <div class="friends-page flex-column">
        <div class="friends-header flex-row">
            <h2 class="page-heading">Друзья и заявки</h2>
            <div class="header-actions flex-row">
                <button type="button" class="chip-btn" class:active={showRecs} onclick={toggleRecs}>
                    Рекомендации
                </button>
                <button type="button" class="chip-btn" disabled={loading} onclick={loadInitial}>
                    ↻ Обновить
                </button>
            </div>
        </div>

        {#if feedback}
            <div class="toast-banner {feedbackType}">{feedback}</div>
        {/if}

        <!-- Invite friend by nickname -->
        <form class="invite-bar flex-row" onsubmit={runSearch}>
            <input
                type="text"
                class="invite-input"
                bind:value={searchQuery}
                placeholder="Найти и пригласить друга по нику…"
            />
            {#if searchQuery || searchDone}
                <button type="button" class="clear-btn" onclick={clearSearch}>×</button>
            {/if}
            <button type="submit" class="invite-btn" disabled={searching || !searchQuery.trim()}>
                {searching ? "Ищу…" : "Найти"}
            </button>
        </form>

        {#if searchDone}
            <div class="section flex-column">
                <span class="friends-title">Результаты поиска <span class="cnt">{searchResults.length}</span></span>
                {#if searchResults.length === 0}
                    <div class="empty-hint">Никого не найдено по запросу «{searchQuery.trim()}»</div>
                {:else}
                    {#each searchResults as p (p.id)}
                        {@render friendRow(p, "search")}
                    {/each}
                {/if}
            </div>
        {/if}

        {#if showRecs}
            <div class="section flex-column">
                <span class="friends-title">Рекомендации</span>
                {#if recsLoading}
                    <div class="empty-hint">Загрузка…</div>
                {:else if recs.length === 0}
                    <div class="empty-hint">Пока нет рекомендаций</div>
                {:else}
                    {#each recs as p (p.id)}
                        {@render friendRow(p, "search")}
                    {/each}
                {/if}
            </div>
        {/if}

        {#if loading}
            <Preloader />
        {:else if loadError}
            <div class="empty-hint">{loadError}</div>
        {:else}
            {#if incoming.length > 0}
                <div class="section flex-column">
                    <span class="friends-title">Входящие заявки <span class="cnt accent">{incoming.length}</span></span>
                    {#each incoming as p (p.id)}
                        {@render friendRow(p, "in")}
                    {/each}
                </div>
            {/if}

            {#if outgoing.length > 0}
                <div class="section flex-column">
                    <span class="friends-title">Исходящие заявки <span class="cnt">{outgoing.length}</span></span>
                    {#each outgoing as p (p.id)}
                        {@render friendRow(p, "out")}
                    {/each}
                </div>
            {/if}

            <div class="section flex-column">
                <span class="friends-title">Мои друзья <span class="cnt">{friends.length}</span></span>
                {#if friends.length === 0}
                    <div class="empty-hint">Список друзей пуст — найди друга по нику сверху и отправь приглашение!</div>
                {:else}
                    {#each friends as p (p.id)}
                        {@render friendRow(p, "friend")}
                    {/each}
                {/if}
                {#if loadingMore}
                    <div class="empty-hint">Загрузка…</div>
                {/if}
            </div>
        {/if}
    </div>
{:else}
    <AuthPlaceholder />
{/if}

<style>
    .friends-page {
        margin: 28px 48px;
        padding-bottom: 40px;
        gap: 18px;
    }

    .friends-header {
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        flex-wrap: wrap;
    }

    .page-heading {
        margin: 0;
        font-size: 24px;
        font-weight: 800;
        color: var(--main-text-color);
    }

    .header-actions {
        gap: 8px;
    }

    .chip-btn {
        height: 32px;
        padding: 0 13px;
        border-radius: 999px;
        border: 1px solid rgba(255, 255, 255, 0.12);
        background: rgba(255, 255, 255, 0.06);
        color: var(--main-text-color);
        font-size: 12.5px;
        font-weight: 700;
        cursor: pointer;
    }

    .chip-btn:hover:not(:disabled) {
        background: rgba(var(--accent-rgb), 0.18);
        border-color: rgba(var(--accent-rgb), 0.45);
    }

    .chip-btn.active {
        background: linear-gradient(135deg, var(--accent-color), var(--accent-deep));
        border-color: transparent;
        color: #fff;
    }

    .toast-banner {
        padding: 9px 14px;
        border-radius: 10px;
        font-size: 13px;
        font-weight: 600;
        background: rgba(255, 255, 255, 0.08);
        border: 1px solid rgba(255, 255, 255, 0.14);
        color: var(--main-text-color);
    }

    .toast-banner.ok {
        background: rgba(34, 158, 92, 0.2);
        border-color: rgba(94, 230, 150, 0.4);
        color: #c8fbe0;
    }

    .toast-banner.err {
        background: rgba(196, 48, 65, 0.22);
        border-color: rgba(255, 110, 124, 0.42);
        color: #ffd5d9;
    }

    .invite-bar {
        position: relative;
        gap: 8px;
        align-items: center;
    }

    .invite-input {
        flex: 1;
        height: 40px;
        border-radius: 11px;
        border: 1px solid rgba(255, 255, 255, 0.12);
        background: rgba(14, 14, 20, 0.65);
        color: var(--main-text-color);
        padding: 0 36px 0 14px;
        font-size: 13.5px;
        outline: none;
    }

    .invite-input:focus {
        border-color: var(--accent-color);
    }

    .clear-btn {
        position: absolute;
        right: 98px;
        width: 24px;
        height: 24px;
        border-radius: 50%;
        border: none;
        background: rgba(255, 255, 255, 0.12);
        color: #fff;
        font-size: 15px;
        cursor: pointer;
    }

    .invite-btn {
        height: 40px;
        padding: 0 18px;
        border-radius: 11px;
        border: none;
        background: linear-gradient(135deg, var(--accent-color), var(--accent-deep));
        color: #fff;
        font-size: 13px;
        font-weight: 700;
        cursor: pointer;
    }

    .invite-btn:disabled {
        opacity: 0.55;
        cursor: default;
    }

    .section {
        gap: 10px;
    }

    .friends-title {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 18px;
        color: var(--main-text-color);
        font-weight: 700;
    }

    .cnt {
        padding: 1px 8px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.08);
        color: var(--secondary-text-color);
        font-size: 12px;
        font-weight: 700;
    }

    .cnt.accent {
        background: linear-gradient(135deg, var(--accent-color), var(--accent-deep));
        color: #fff;
    }

    .friend {
        width: 100%;
        min-height: 88px;
        padding: 12px 16px;
        border-radius: 14px;
        align-items: center;
        justify-content: space-between;
        box-sizing: border-box;
        cursor: pointer;
        background-color: var(--alt-background-color);
        border: 1px solid rgba(255, 255, 255, 0.07);
        content-visibility: auto;
        contain-intrinsic-size: auto 92px;
        gap: 12px;
        transition: border-color 0.16s ease, background-color 0.16s ease;
    }

    .friend:hover {
        border-color: rgba(var(--accent-rgb), 0.4);
        background-color: rgba(255, 255, 255, 0.055);
    }

    .friends-main {
        align-items: center;
        gap: 14px;
        min-width: 0;
        flex: 1;
    }

    .friend-info {
        min-width: 0;
        gap: 3px;
    }

    .friend-name {
        align-items: center;
        gap: 7px;
        flex-wrap: wrap;
    }

    .friend-username {
        font-size: 16px;
        color: var(--main-text-color);
        font-weight: 700;
    }

    .lottie-badge {
        height: 20px;
        width: 20px;
    }

    .friend-meta {
        align-items: center;
        gap: 8px;
    }

    .status-pill {
        font-size: 11.5px;
        font-weight: 600;
        color: var(--third-text-color);
    }

    .status-pill.online {
        color: #5ee696;
    }

    .friends-count {
        color: var(--secondary-text-color);
        font-size: 11.5px;
    }

    .friend-status {
        font-size: 12.5px;
        color: var(--third-text-color);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: 520px;
    }

    .friend-buttons {
        gap: 8px;
        align-items: center;
        flex-shrink: 0;
    }

    .rel-badge {
        padding: 5px 12px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 700;
    }

    .rel-badge.ok {
        background: rgba(94, 230, 150, 0.16);
        border: 1px solid rgba(94, 230, 150, 0.35);
        color: #79f2aa;
    }

    .empty-hint {
        color: var(--secondary-text-color);
        font-size: 13.5px;
        padding: 8px 0;
    }
</style>
