<script>
    import { createEventDispatcher, onMount, onDestroy } from "svelte";
    import CloseIcon from "../../icons/close.svg";
    import Icon from "../elements/Icon.svelte";
    import RandomAnimeModal from "../discover/RandomAnimeModal.svelte";
    import {
        watchTogetherStore,
        hostWatchTogetherRoom,
        joinWatchTogetherRoom,
        leaveWatchTogetherRoom,
        startWatchTogetherTunnel,
        stopWatchTogetherTunnel,
        sendWatchTogetherChat,
        sendWatchTogetherMedia,
        addWatchTogetherSuggestion,
        voteWatchTogetherSuggestion,
        removeWatchTogetherSuggestion,
        setWatchTogetherMediaStatus,
    } from "../stores/watchTogetherStore.js";
    import { resolveRoomMedia } from "../../watchTogetherMedia.js";

    export let showed = true;

    const dispatch = createEventDispatcher();
    const NICK_KEY = "wt_nickname";
    const ADDR_KEY = "wt_last_address";
    const PORT_KEY = "wt_last_port";

    let tab = "host"; // "host" | "join"
    let roomTab = "chat"; // "chat" | "suggestions" | "friends"
    let nickname = localStorage.getItem(NICK_KEY) || "";
    let selfAvatar = "";
    let selfProfileId = null;
    let friendsList = [];
    let friendsLoading = false;
    let port = localStorage.getItem(PORT_KEY) || "48123";
    let joinAddress = localStorage.getItem(ADDR_KEY) || "";
    let joinCode = "";
    let busy = false;
    let localError = null;
    let copiedText = "";
    let chatInput = "";
    let chatNode = null;
    let showScrollDown = false;
    let detectedAddresses = [];
    let copyTimer = null;
    let openMediaController = null;

    // Suggestions search state
    let searchQuery = "";
    let searchResults = [];
    let searching = false;
    let searchTimer = null;
    let loadingSuggestionId = null;
    let showRandomModal = false;
    let autoStartTunnel = false;
    let tunnelBusy = false;

    $: wt = $watchTogetherStore;
    $: sortedSuggestions = [...(wt.suggestions || [])].sort(
        (a, b) => (b.votes?.length || 0) - (a.votes?.length || 0) || (b.addedAt || 0) - (a.addedAt || 0)
    );
    $: bufferingText = wt.buffering?.length
        ? `${wt.buffering.map((b) => b.name).join(", ")} буферизует...`
        : "";

    function isNearBottom(el) {
        if (!el) return true;
        return el.scrollHeight - el.scrollTop - el.clientHeight < 90;
    }

    function scrollToBottomNow() {
        if (!chatNode) return;
        chatNode.scrollTop = chatNode.scrollHeight;
        showScrollDown = false;
    }

    function handleChatScroll(e) {
        showScrollDown = !isNearBottom(e.currentTarget);
    }

    function autoScroll(node, count) {
        chatNode = node;
        let lastCount = count;
        requestAnimationFrame(() => {
            node.scrollTop = node.scrollHeight;
            showScrollDown = false;
        });
        return {
            update(nextCount) {
                if (nextCount === lastCount) return;
                lastCount = nextCount;
                const shouldFollow = isNearBottom(node);
                requestAnimationFrame(() => {
                    if (shouldFollow) {
                        node.scrollTop = node.scrollHeight;
                        showScrollDown = false;
                    } else {
                        showScrollDown = true;
                    }
                });
            },
            destroy() {
                if (chatNode === node) chatNode = null;
            },
        };
    }

    function close() {
        dispatch("closeModal");
    }

    function copyValue(value, label) {
        if (!navigator.clipboard) return;
        navigator.clipboard.writeText(value).then(() => {
            copiedText = label;
            clearTimeout(copyTimer);
            copyTimer = setTimeout(() => (copiedText = ""), 2000);
        }).catch(() => {});
    }

    function onAddressInput() {
        const val = joinAddress.trim();
        const hashIdx = val.lastIndexOf("#");
        if (hashIdx > 0 && hashIdx < val.length - 1) {
            const addrPart = val.slice(0, hashIdx).trim();
            const codePart = val.slice(hashIdx + 1).trim().toUpperCase();
            if (addrPart && /^[A-Z0-9]{4,8}$/.test(codePart)) {
                joinAddress = addrPart;
                joinCode = codePart;
            }
        }
    }

    async function loadFriends() {
        if (!window.anixSession?.id || !window.anixApi?.profileFriends) return;
        friendsLoading = true;
        try {
            const res = await window.anixApi.profileFriends.get(window.anixSession.id, 0);
            friendsList = Array.isArray(res?.content) ? res.content : [];
        } catch {
            friendsList = [];
        } finally {
            friendsLoading = false;
        }
    }

    function getInviteString(addr) {
        return `${addr}:${wt.port}#${wt.roomCode}`;
    }

    function getTunnelInvite() {
        return wt.tunnel?.url ? `${wt.tunnel.url}#${wt.roomCode}` : "";
    }

    async function onStartTunnel() {
        if (tunnelBusy) return;
        tunnelBusy = true;
        localError = null;
        try {
            await startWatchTogetherTunnel();
        } catch (err) {
            localError = err?.message || "Не удалось поднять временный сервер";
        } finally {
            tunnelBusy = false;
        }
    }

    async function onStopTunnel() {
        if (tunnelBusy) return;
        tunnelBusy = true;
        try {
            await stopWatchTogetherTunnel();
        } finally {
            tunnelBusy = false;
        }
    }

    async function onHost() {
        localError = null;
        busy = true;
        try {
            const name = nickname.trim() || "Хост";
            localStorage.setItem(NICK_KEY, name);
            localStorage.setItem(PORT_KEY, String(port || 48123));
            await hostWatchTogetherRoom({
                name,
                port: Number(port || 48123),
                avatar: selfAvatar,
                profileId: selfProfileId,
            });
            loadFriends();
            if (autoStartTunnel) {
                onStartTunnel();
            }
        } catch (err) {
            localError = err?.message || "Не удалось создать комнату";
        } finally {
            busy = false;
        }
    }

    async function onJoin() {
        localError = null;
        busy = true;
        try {
            const name = nickname.trim() || "Гость";
            localStorage.setItem(NICK_KEY, name);
            localStorage.setItem(ADDR_KEY, joinAddress.trim());
            await joinWatchTogetherRoom({
                address: joinAddress.trim(),
                roomCode: joinCode.trim(),
                name,
                avatar: selfAvatar,
                profileId: selfProfileId,
            });
            loadFriends();
        } catch (err) {
            localError = err?.message || "Не удалось подключиться";
        } finally {
            busy = false;
        }
    }

    async function onLeave() {
        localError = null;
        busy = true;
        try {
            await leaveWatchTogetherRoom();
        } finally {
            busy = false;
        }
    }

    function onSendChat(e) {
        e?.preventDefault();
        if (!chatInput.trim()) return;
        sendWatchTogetherChat(chatInput);
        chatInput = "";
        requestAnimationFrame(scrollToBottomNow);
    }

    async function runSuggestSearch() {
        const q = searchQuery.trim();
        if (!q || !window.anixApi) {
            searchResults = [];
            return;
        }
        searching = true;
        localError = null;
        try {
            const res = await window.anixApi.search.releases({ query: q, searchBy: 0 }, 0);
            const items = res?.releases ?? res?.content ?? [];
            searchResults = Array.isArray(items) ? items.slice(0, 8) : [];
        } catch {
            searchResults = [];
            localError = "Не удалось выполнить поиск аниме";
        } finally {
            searching = false;
        }
    }

    function onSearchInput() {
        clearTimeout(searchTimer);
        if (!searchQuery.trim()) {
            searchResults = [];
            return;
        }
        searchTimer = setTimeout(runSuggestSearch, 500);
    }

    function suggestAnime(anime) {
        if (!anime?.id) return;
        addWatchTogetherSuggestion({
            releaseId: anime.id,
            title: anime.title_ru || anime.title_original || `Релиз #${anime.id}`,
            titleOriginal: anime.title_original || "",
            image: anime.image || "",
            episodesTotal: Number.isInteger(anime.episodes_total) ? anime.episodes_total : null,
            episodesReleased: Number.isInteger(anime.episodes_released) ? anime.episodes_released : null,
            year: anime.year ?? "",
        });
        searchQuery = "";
        searchResults = [];
    }

    function openSuggestionRelease(suggestion) {
        window.updateViewportComponent(8, { id: suggestion.releaseId });
        close();
    }

    async function playSuggestionFirstEpisode(suggestion) {
        loadingSuggestionId = suggestion.id;
        localError = null;
        openMediaController?.abort();
        const controller = new AbortController();
        openMediaController = controller;
        try {
            const resolved = await resolveRoomMedia(
                { releaseId: suggestion.releaseId, episodePosition: 1 },
                controller.signal
            );
            if (controller.signal.aborted) return;
            sendWatchTogetherMedia({
                media: {
                    releaseId: resolved.release.id,
                    releaseTitle: resolved.release.title_ru || suggestion.title,
                    dubberId: resolved.source?.type?.id ?? null,
                    dubberName: resolved.source?.type?.name ?? "",
                    sourceId: resolved.source?.id ?? null,
                    sourceName: resolved.source?.name ?? "",
                    episodePosition: resolved.episode.position,
                    episodeName: resolved.episode.name ?? "",
                },
                paused: false,
                currentTime: 0,
            });
            window.updateViewportComponent(11, {
                src: resolved.playback.src,
                currentQuality: resolved.playback.quality,
                avaliableQuality: resolved.playback.qualities,
                release: resolved.release,
                episodes: resolved.episodes,
                currentEpisode: resolved.episode,
                episodeSource: resolved.source,
            });
            close();
        } catch (err) {
            if (!controller.signal.aborted) {
                localError = err?.message || "Не удалось запустить серию";
            }
        } finally {
            loadingSuggestionId = null;
        }
    }

    async function openCurrentRoomMedia() {
        if (!wt.media) return;
        openMediaController?.abort();
        const controller = new AbortController();
        openMediaController = controller;
        setWatchTogetherMediaStatus({ resolving: true, error: null });
        try {
            const resolved = await resolveRoomMedia(wt.media, controller.signal);
            if (controller.signal.aborted) return;
            setWatchTogetherMediaStatus({ resolving: false, error: null });
            window.updateViewportComponent(11, {
                src: resolved.playback.src,
                currentQuality: resolved.playback.quality,
                avaliableQuality: resolved.playback.qualities,
                release: resolved.release,
                episodes: resolved.episodes,
                currentEpisode: resolved.episode,
                episodeSource: resolved.source,
                wtRemote: true,
                wtPlayback: wt.playback,
            });
            close();
        } catch (err) {
            if (controller.signal.aborted) return;
            const message = err?.message || "Не удалось открыть серию";
            setWatchTogetherMediaStatus({ resolving: false, error: message });
            localError = message;
        }
    }

    function formatTime(ts) {
        const d = new Date(ts);
        const h = String(d.getHours()).padStart(2, "0");
        const m = String(d.getMinutes()).padStart(2, "0");
        return `${h}:${m}`;
    }

    function onKeyDown(e) {
        if (e.key === "Escape") close();
    }

    onMount(async () => {
        window.addEventListener("keydown", onKeyDown);
        if (window.anixSession?.id && window.anixApi) {
            selfProfileId = window.anixSession.id;
            try {
                const res = await window.anixApi.profile.get(window.anixSession.id);
                if (res?.profile?.login && !nickname) {
                    nickname = res.profile.login;
                }
                if (res?.profile?.avatar) {
                    selfAvatar = res.profile.avatar;
                }
            } catch {
                // ignore
            }
            if (wt.active) loadFriends();
        }
        try {
            detectedAddresses = await window.watchTogether.getAddresses();
        } catch {
            detectedAddresses = [];
        }
    });

    onDestroy(() => {
        window.removeEventListener("keydown", onKeyDown);
        clearTimeout(copyTimer);
        clearTimeout(searchTimer);
        openMediaController?.abort();
    });
</script>

{#if showed}
    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
    <div class="wt-backdrop" onclick={close}>
        <div class="wt-modal flex-column" class:wt-modal-active={wt.active} onclick={(e) => e.stopPropagation()}>
            <div class="wt-header flex-row">
                <div class="wt-header-left flex-column">
                    <span class="wt-title">Совместный просмотр</span>
                    {#if wt.active}
                        <span class="wt-subtitle">
                            <span class="wt-dot-online"></span>
                            {wt.mode === "host" ? "Вы хост" : "Подключено"} · Комната {wt.roomCode}
                            {#if wt.mode === "guest" && wt.rttMs !== null}
                                <span class="wt-rtt-chip">{wt.rttMs} мс</span>
                            {/if}
                        </span>
                    {:else}
                        <span class="wt-subtitle">Смотрите аниме синхронно с друзьями</span>
                    {/if}
                </div>
                <button class="wt-close-btn" onclick={close} aria-label="Закрыть">
                    <Icon src={CloseIcon} varColor="--main-text-color" size={{ width: 16, height: 16 }} />
                </button>
            </div>

            {#if localError || wt.error}
                <div class="wt-error">{localError || wt.error}</div>
            {/if}

            {#if bufferingText && wt.active}
                <div class="wt-buffering-bar">⏳ {bufferingText}</div>
            {/if}

            {#if wt.active}
                <div class="wt-active-grid">
                    <div class="wt-sidebar flex-column">
                        <div class="wt-card flex-column">
                            <span class="wt-label">Код комнаты</span>
                            <div class="wt-copy-row flex-row">
                                <span class="wt-code">{wt.roomCode}</span>
                                <button
                                    class="wt-mini-btn"
                                    onclick={() => copyValue(wt.roomCode, "code")}
                                >
                                    {copiedText === "code" ? "Скопировано" : "Копировать"}
                                </button>
                            </div>
                        </div>

                        {#if wt.mode === "host"}
                            <div class="wt-card wt-tunnel-card flex-column">
                                <span class="wt-label">🌐 Временный сервер (интернет)</span>
                                {#if wt.tunnel?.status === "ready" && wt.tunnel?.url}
                                    <div class="wt-addr-row flex-row">
                                        <div class="flex-column wt-addr-info">
                                            <span class="wt-addr-val wt-tunnel-ok">{wt.tunnel.url}</span>
                                            <span class="wt-addr-label">Работает без VPN · закроется сам</span>
                                        </div>
                                        <button
                                            class="wt-mini-btn wt-add-btn"
                                            onclick={() => copyValue(getTunnelInvite(), "tunnel")}
                                        >
                                            {copiedText === "tunnel" ? "✓" : "Инвайт"}
                                        </button>
                                    </div>
                                    <button class="wt-mini-btn" disabled={tunnelBusy} onclick={onStopTunnel}>
                                        Выключить временный сервер
                                    </button>
                                {:else if wt.tunnel?.status === "downloading"}
                                    <span class="wt-hint">
                                        Скачивание cloudflared{wt.tunnel.progress !== null ? ` (${wt.tunnel.progress}%)` : "..."}
                                    </span>
                                {:else if wt.tunnel?.status === "starting"}
                                    <span class="wt-hint">Запуск временного сервера...</span>
                                {:else}
                                    {#if wt.tunnel?.status === "error" && wt.tunnel?.error}
                                        <span class="wt-tunnel-err">{wt.tunnel.error}</span>
                                    {:else}
                                        <span class="wt-hint">
                                            Создаст временный публичный адрес (Cloudflare Tunnel), чтобы друзья подключились без VPN.
                                        </span>
                                    {/if}
                                    <button
                                        class="wt-mini-btn wt-add-btn"
                                        disabled={tunnelBusy}
                                        onclick={onStartTunnel}
                                    >
                                        {wt.tunnel?.status === "error" ? "Повторить запуск" : "Поднять временный сервер"}
                                    </button>
                                {/if}
                            </div>

                            <div class="wt-card flex-column">
                                <span class="wt-label">Локальные / VPN адреса (порт {wt.port})</span>
                                {#if (wt.addresses?.length ? wt.addresses : detectedAddresses).length > 0}
                                    {#each wt.addresses?.length ? wt.addresses : detectedAddresses as addr}
                                        <div class="wt-addr-row flex-row">
                                            <div class="flex-column wt-addr-info">
                                                <span class="wt-addr-val">{addr.address}:{wt.port}</span>
                                                <span class="wt-addr-label">{addr.label}</span>
                                            </div>
                                            <button
                                                class="wt-mini-btn"
                                                title="Скопировать приглашение одной строкой (IP:PORT#КОД)"
                                                onclick={() =>
                                                    copyValue(getInviteString(addr.address), addr.address)}
                                            >
                                                {copiedText === addr.address ? "✓" : "Инвайт"}
                                            </button>
                                        </div>
                                    {/each}
                                {:else}
                                    <span class="wt-hint">Не удалось определить IP-адрес автоматически.</span>
                                {/if}
                                <span class="wt-hint">
                                    Используйте Radmin VPN, Tailscale, ZeroTier или туннель (cloudflared).
                                </span>
                            </div>
                        {/if}

                        <div class="wt-card flex-column">
                            <span class="wt-label">Участники ({wt.participants.length})</span>
                            <div class="wt-participants flex-column">
                                {#each wt.participants as p (p.id)}
                                    <div class="wt-participant flex-row">
                                        <span class="wt-p-name">
                                            {#if p.avatar}
                                                <img src={p.avatar} alt="" class="wt-p-avatar" />
                                            {:else}
                                                <span class="wt-p-avatar-ph">{(p.name || "?")[0].toUpperCase()}</span>
                                            {/if}
                                            <span class="wt-p-text">{p.name}{#if p.id === wt.selfId} <span class="wt-muted">(вы)</span>{/if}</span>
                                        </span>
                                        {#if p.isHost}
                                            <span class="wt-badge">Хост</span>
                                        {/if}
                                    </div>
                                {/each}
                            </div>
                        </div>

                        {#if wt.media}
                            <div class="wt-card flex-column">
                                <span class="wt-label">Сейчас в комнате</span>
                                <span class="wt-media-title">{wt.media.releaseTitle || `Релиз #${wt.media.releaseId}`}</span>
                                <span class="wt-addr-label">
                                    {wt.media.episodeName || `Серия ${wt.media.episodePosition}`}
                                    {#if wt.media.dubberName} · {wt.media.dubberName}{/if}
                                </span>
                                <button
                                    class="wt-primary-btn"
                                    disabled={wt.resolvingMedia}
                                    onclick={openCurrentRoomMedia}
                                >
                                    {wt.resolvingMedia ? "Загрузка..." : "Открыть серию"}
                                </button>
                            </div>
                        {/if}

                        <button class="wt-danger-btn" disabled={busy} onclick={onLeave}>
                            {wt.mode === "host" ? "Закрыть комнату" : "Покинуть комнату"}
                        </button>
                    </div>

                    <div class="wt-right-col flex-column">
                        <div class="wt-tabs flex-row wt-room-tabs">
                            <button
                                class="wt-tab wt-tab-sm"
                                class:wt-tab-active={roomTab === "chat"}
                                onclick={() => (roomTab = "chat")}
                            >
                                Чат ({wt.messages.length})
                            </button>
                            <button
                                class="wt-tab wt-tab-sm"
                                class:wt-tab-active={roomTab === "suggestions"}
                                onclick={() => (roomTab = "suggestions")}
                            >
                                Предложения ({wt.suggestions?.length || 0})
                            </button>
                            <button
                                class="wt-tab wt-tab-sm"
                                class:wt-tab-active={roomTab === "friends"}
                                onclick={() => {
                                    roomTab = "friends";
                                    if (!friendsList.length) loadFriends();
                                }}
                            >
                                Друзья
                            </button>
                        </div>

                        {#if roomTab === "chat"}
                            <div class="wt-chat-messages-wrap">
                                <div
                                    class="wt-chat-messages flex-column"
                                    use:autoScroll={wt.messages.length}
                                    onscroll={handleChatScroll}
                                >
                                    {#each wt.messages as msg (msg.id)}
                                        {#if msg.type === "system"}
                                            <div class="wt-msg-system">{msg.text}</div>
                                        {:else}
                                            <div
                                                class="wt-msg flex-column"
                                                class:wt-msg-self={msg.senderId === wt.selfId}
                                            >
                                                <div class="wt-msg-meta flex-row">
                                                    <span class="wt-msg-sender">
                                                        {#if msg.senderAvatar}
                                                            <img src={msg.senderAvatar} alt="" class="wt-msg-avatar" />
                                                        {/if}
                                                        {msg.senderName}
                                                    </span>
                                                    <span class="wt-msg-time">{formatTime(msg.timestamp)}</span>
                                                </div>
                                                <span class="wt-msg-text">{msg.text}</span>
                                            </div>
                                        {/if}
                                    {/each}
                                </div>
                                {#if showScrollDown}
                                    <button
                                        type="button"
                                        class="wt-scroll-down"
                                        title="Прокрутить вниз"
                                        onclick={scrollToBottomNow}
                                    >
                                        ↓
                                    </button>
                                {/if}
                            </div>
                            <form class="wt-chat-form flex-row" onsubmit={onSendChat}>
                                <input
                                    type="text"
                                    class="wt-input wt-chat-input"
                                    placeholder="Написать сообщение..."
                                    maxlength="500"
                                    bind:value={chatInput}
                                />
                                <button type="submit" class="wt-send-btn">Отправить</button>
                            </form>
                        {:else if roomTab === "suggestions"}
                            <div class="wt-suggest-panel flex-column">
                                <form
                                    class="wt-search-row flex-row"
                                    onsubmit={(e) => {
                                        e.preventDefault();
                                        clearTimeout(searchTimer);
                                        runSuggestSearch();
                                    }}
                                >
                                    <input
                                        type="text"
                                        class="wt-input wt-chat-input"
                                        placeholder="Найти и предложить аниме..."
                                        bind:value={searchQuery}
                                        oninput={onSearchInput}
                                    />
                                    <button type="submit" class="wt-mini-btn wt-search-btn" disabled={searching}>
                                        {searching ? "..." : "Поиск"}
                                    </button>
                                    <button
                                        type="button"
                                        class="wt-mini-btn wt-search-btn"
                                        title="Случайное аниме по любимым жанрам"
                                        onclick={() => (showRandomModal = true)}
                                    >
                                        🎲
                                    </button>
                                </form>

                                {#if searchResults.length > 0}
                                    <div class="wt-search-results flex-column">
                                        {#each searchResults as item (item.id)}
                                            <div class="wt-search-item flex-row">
                                                <img
                                                    class="wt-s-poster"
                                                    src={item.image || "./assets/images/no_image.jpg"}
                                                    alt={item.title_ru}
                                                />
                                                <div class="flex-column wt-s-info">
                                                    <span class="wt-s-title">{item.title_ru}</span>
                                                    <span class="wt-addr-label">
                                                        {item.year || ""}{item.episodes_released ? ` · ${item.episodes_released} эп.` : ""}
                                                    </span>
                                                </div>
                                                <button
                                                    type="button"
                                                    class="wt-mini-btn wt-add-btn"
                                                    onclick={() => suggestAnime(item)}
                                                >
                                                    + Предложить
                                                </button>
                                            </div>
                                        {/each}
                                    </div>
                                {/if}

                                <div class="wt-suggest-list flex-column">
                                    {#if sortedSuggestions.length === 0}
                                        <div class="wt-suggest-empty">
                                            Пока нет предложений. Найди аниме выше или нажми «Предложить в комнату» на странице любого релиза!
                                        </div>
                                    {:else}
                                        {#each sortedSuggestions as s (s.id)}
                                            {@const voted = s.votes?.includes(wt.selfId)}
                                            {@const canRemove = s.addedById === wt.selfId || wt.mode === "host"}
                                            <div class="wt-suggest-card flex-row">
                                                <img
                                                    class="wt-s-poster"
                                                    src={s.image || "./assets/images/no_image.jpg"}
                                                    alt={s.title}
                                                />
                                                <div class="flex-column wt-s-info">
                                                    <span class="wt-s-title">{s.title}</span>
                                                    <span class="wt-addr-label">
                                                        Предложил: {s.addedByName}{s.year ? ` · ${s.year}` : ""}
                                                    </span>
                                                    <div class="wt-s-actions flex-row">
                                                        <button
                                                            type="button"
                                                            class="wt-vote-btn"
                                                            class:wt-vote-active={voted}
                                                            onclick={() => voteWatchTogetherSuggestion(s.id)}
                                                        >
                                                            👍 {s.votes?.length || 0}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            class="wt-mini-btn wt-play-s-btn"
                                                            disabled={loadingSuggestionId === s.id}
                                                            onclick={() => playSuggestionFirstEpisode(s)}
                                                        >
                                                            {loadingSuggestionId === s.id ? "..." : "▶ 1 серия"}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            class="wt-mini-btn"
                                                            onclick={() => openSuggestionRelease(s)}
                                                        >
                                                            Релиз
                                                        </button>
                                                        {#if canRemove}
                                                            <button
                                                                type="button"
                                                                class="wt-remove-btn"
                                                                title="Удалить предложение"
                                                                onclick={() => removeWatchTogetherSuggestion(s.id)}
                                                            >
                                                                ✕
                                                            </button>
                                                        {/if}
                                                    </div>
                                                </div>
                                            </div>
                                        {/each}
                                    {/if}
                                </div>
                            </div>
                        {:else}
                            <div class="wt-suggest-panel flex-column">
                                <span class="wt-hint">
                                    Отправьте другу строку приглашения (формат <b>IP:PORT#КОД</b>) — при вставке в поле адреса код подставится сам. API Anixart не поддерживает отправку личных сообщений в официальное приложение.
                                </span>
                                <div class="wt-suggest-list flex-column">
                                    {#if !window.anixSession}
                                        <div class="wt-suggest-empty">Войдите в аккаунт Anixart, чтобы видеть список друзей.</div>
                                    {:else if friendsLoading}
                                        <div class="wt-suggest-empty">Загрузка друзей...</div>
                                    {:else if friendsList.length === 0}
                                        <div class="wt-suggest-empty">Список друзей пуст.</div>
                                    {:else}
                                        {#each friendsList as friend (friend.id)}
                                            {@const inRoom = wt.participants.some((p) => p.profileId === friend.id)}
                                            {@const primaryAddr = (wt.addresses?.length ? wt.addresses : detectedAddresses)[0]?.address}
                                            {@const friendInvite = wt.tunnel?.url ? getTunnelInvite() : (primaryAddr ? getInviteString(primaryAddr) : "")}
                                            <div class="wt-suggest-card flex-row">
                                                {#if friend.avatar}
                                                    <img class="wt-friend-avatar" src={friend.avatar} alt={friend.login} />
                                                {:else}
                                                    <span class="wt-p-avatar-ph">{(friend.login || "?")[0].toUpperCase()}</span>
                                                {/if}
                                                <div class="flex-column wt-s-info">
                                                    <span class="wt-s-title">{friend.login}</span>
                                                    <span class="wt-addr-label">
                                                        {#if inRoom}
                                                            В вашей комнате
                                                        {:else if friend.is_online}
                                                            В сети в Anixart
                                                        {:else}
                                                            Не в сети
                                                        {/if}
                                                    </span>
                                                </div>
                                                {#if inRoom}
                                                    <span class="wt-in-room-badge">В комнате</span>
                                                {:else if wt.mode === "host" && friendInvite}
                                                    <button
                                                        type="button"
                                                        class="wt-mini-btn wt-add-btn"
                                                        onclick={() => copyValue(friendInvite, `fr-${friend.id}`)}
                                                    >
                                                        {copiedText === `fr-${friend.id}` ? "Скопировано!" : "Пригласить"}
                                                    </button>
                                                {/if}
                                            </div>
                                        {/each}
                                    {/if}
                                </div>
                            </div>
                        {/if}
                    </div>
                </div>
            {:else}
                <div class="wt-setup flex-column">
                    <div class="wt-tabs flex-row">
                        <button
                            class="wt-tab"
                            class:wt-tab-active={tab === "host"}
                            onclick={() => {
                                tab = "host";
                                localError = null;
                            }}
                        >
                            Создать комнату
                        </button>
                        <button
                            class="wt-tab"
                            class:wt-tab-active={tab === "join"}
                            onclick={() => {
                                tab = "join";
                                localError = null;
                            }}
                        >
                            Войти в комнату
                        </button>
                    </div>

                    <div class="wt-field flex-column">
                        <label class="wt-label" for="wt-nick">Ваш ник</label>
                        <input
                            id="wt-nick"
                            class="wt-input"
                            type="text"
                            maxlength="32"
                            placeholder="Например, Артём"
                            bind:value={nickname}
                        />
                    </div>

                    {#if tab === "host"}
                        <div class="wt-field flex-column">
                            <label class="wt-label" for="wt-port">Порт сервера</label>
                            <input
                                id="wt-port"
                                class="wt-input"
                                type="number"
                                min="1024"
                                max="65535"
                                bind:value={port}
                            />
                        </div>

                        {#if detectedAddresses.length > 0}
                            <div class="wt-card flex-column">
                                <span class="wt-label">Доступные адреса на этом ПК</span>
                                {#each detectedAddresses as addr}
                                    <div class="wt-addr-row flex-row">
                                        <span class="wt-addr-val">{addr.address}:{port || 48123}</span>
                                        <span class="wt-addr-label">{addr.label}</span>
                                    </div>
                                {/each}
                            </div>
                        {/if}

                        <span class="wt-hint">
                            Управлять паузой, перемоткой и выбором серии могут все участники. Для подключения через интернет используйте Radmin VPN, Tailscale, ZeroTier или cloudflared.
                        </span>

                        <label class="wt-tunnel-check flex-row">
                            <input type="checkbox" bind:checked={autoStartTunnel} />
                            <span>
                                <b>🌐 Временный сервер для интернета (без VPN)</b><br />
                                <small class="wt-hint">Поднимет временный публичный адрес (Cloudflare Tunnel), закроется сам при выходе из комнаты.</small>
                            </span>
                        </label>

                        <button class="wt-primary-btn" disabled={busy} onclick={onHost}>
                            {busy ? "Запуск..." : "Создать комнату"}
                        </button>
                    {:else}
                        <div class="wt-field flex-column">
                            <label class="wt-label" for="wt-addr">Адрес хоста</label>
                            <input
                                id="wt-addr"
                                class="wt-input"
                                type="text"
                                placeholder="26.12.34.56:48123 или IP:PORT#КОД"
                                bind:value={joinAddress}
                                oninput={onAddressInput}
                            />
                        </div>
                        <div class="wt-field flex-column">
                            <label class="wt-label" for="wt-code">Код комнаты</label>
                            <input
                                id="wt-code"
                                class="wt-input wt-code-input"
                                type="text"
                                maxlength="8"
                                placeholder="ABC123"
                                bind:value={joinCode}
                            />
                        </div>

                        <button
                            class="wt-primary-btn"
                            disabled={busy || !joinAddress.trim() || !joinCode.trim()}
                            onclick={onJoin}
                        >
                            {busy ? "Подключение..." : "Подключиться"}
                        </button>
                    {/if}
                </div>
            {/if}
        </div>
    </div>
{/if}

{#if showRandomModal}
    <RandomAnimeModal showed={showRandomModal} on:closeModal={() => (showRandomModal = false)} />
{/if}

<style>
    .wt-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.62);
        z-index: 60;
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .wt-modal {
        width: 820px;
        max-width: calc(100vw - 60px);
        max-height: calc(100vh - 56px);
        background: var(--background-color);
        border: 1px solid var(--alt-gray-background-color, #2c2828);
        border-radius: 16px;
        padding: 20px 24px;
        box-sizing: border-box;
        gap: 12px;
        overflow: hidden;
        color: var(--main-text-color);
    }

    .wt-modal-active {
        height: min(640px, calc(100vh - 56px));
    }

    .wt-header {
        justify-content: space-between;
        align-items: center;
        flex-shrink: 0;
    }

    .wt-title {
        font-size: 20px;
        font-weight: 700;
    }

    .wt-subtitle {
        font-size: 13px;
        color: var(--secondary-text-color);
        display: flex;
        align-items: center;
        gap: 6px;
    }

    .wt-dot-online {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #52b628;
        display: inline-block;
    }

    .wt-rtt-chip {
        font-size: 11px;
        font-weight: 600;
        color: #7ee36a;
        background: rgba(82, 182, 40, 0.16);
        padding: 1px 6px;
        border-radius: 6px;
    }

    .wt-close-btn {
        width: 34px;
        height: 34px;
        border-radius: 10px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--alt-background-color);
    }

    .wt-close-btn:hover {
        background: var(--select-button-color);
    }

    .wt-error {
        flex-shrink: 0;
        background: rgba(221, 27, 27, 0.16);
        border: 1px solid rgba(221, 27, 27, 0.45);
        color: #ff8a8a;
        padding: 8px 12px;
        border-radius: 10px;
        font-size: 13px;
    }

    .wt-buffering-bar {
        flex-shrink: 0;
        font-size: 12px;
        color: #ffd57a;
        background: rgba(223, 150, 14, 0.16);
        border: 1px solid rgba(223, 150, 14, 0.35);
        padding: 6px 12px;
        border-radius: 9px;
    }

    .wt-tabs {
        gap: 8px;
        flex-shrink: 0;
    }

    .wt-tab {
        flex: 1;
        height: 38px;
        border-radius: 10px;
        background: var(--alt-background-color);
        color: var(--secondary-text-color);
        font-weight: 600;
        font-size: 14px;
        transition: background-color 0.15s;
    }

    .wt-tab-sm {
        height: 34px;
        font-size: 13px;
        background: var(--background-color);
    }

    .wt-tab-active {
        background: var(--slider-button-active-color, #cc2e56);
        color: #fff;
    }

    .wt-setup {
        gap: 12px;
        overflow-y: auto;
    }

    .wt-field {
        gap: 6px;
    }

    .wt-label {
        font-size: 12px;
        font-weight: 600;
        color: var(--secondary-text-color);
        text-transform: uppercase;
        letter-spacing: 0.04em;
    }

    .wt-input {
        height: 38px;
        border-radius: 10px;
        border: 1px solid var(--alt-gray-background-color, #2c2828);
        background: var(--alt-background-color);
        color: var(--main-text-color);
        padding: 0 12px;
        font-size: 14px;
        box-sizing: border-box;
    }

    .wt-input:focus {
        border-color: var(--slider-button-active-color, #cc2e56);
    }

    .wt-code-input {
        text-transform: uppercase;
        letter-spacing: 0.18em;
        font-weight: 700;
    }

    .wt-card {
        background: var(--alt-background-color);
        border-radius: 12px;
        padding: 12px;
        gap: 8px;
        flex-shrink: 0;
    }

    .wt-copy-row {
        justify-content: space-between;
        align-items: center;
    }

    .wt-code {
        font-size: 22px;
        font-weight: 800;
        letter-spacing: 0.16em;
    }

    .wt-addr-row {
        justify-content: space-between;
        align-items: center;
        gap: 8px;
    }

    .wt-addr-info {
        min-width: 0;
    }

    .wt-addr-val {
        font-size: 13px;
        font-weight: 600;
        word-break: break-all;
    }

    .wt-addr-label {
        font-size: 11px;
        color: var(--third-text-color);
    }

    .wt-media-title {
        font-size: 14px;
        font-weight: 700;
    }

    .wt-hint {
        font-size: 12px;
        color: var(--third-text-color);
        line-height: 1.4;
    }

    .wt-mini-btn {
        background: var(--select-button-color);
        color: var(--main-text-color);
        border-radius: 8px;
        padding: 5px 10px;
        font-size: 12px;
        font-weight: 600;
        white-space: nowrap;
    }

    .wt-mini-btn:hover:not(:disabled) {
        background: var(--settings-dropdown-selected-color);
    }

    .wt-mini-btn:disabled {
        opacity: 0.6;
        cursor: default;
    }

    .wt-primary-btn {
        height: 40px;
        border-radius: 10px;
        background: var(--slider-button-active-color, #cc2e56);
        color: #fff;
        font-weight: 700;
        font-size: 14px;
        flex-shrink: 0;
    }

    .wt-primary-btn:hover:not(:disabled) {
        filter: brightness(1.08);
    }

    .wt-primary-btn:disabled {
        opacity: 0.6;
        cursor: default;
    }

    .wt-danger-btn {
        height: 36px;
        border-radius: 10px;
        background: rgba(190, 20, 20, 0.22);
        color: #ff8e8e;
        font-weight: 600;
        font-size: 13px;
        flex-shrink: 0;
    }

    .wt-danger-btn:hover:not(:disabled) {
        background: rgba(190, 20, 20, 0.35);
    }

    .wt-active-grid {
        display: grid;
        grid-template-columns: 270px 1fr;
        gap: 14px;
        flex: 1 1 0;
        min-height: 0;
        overflow: hidden;
    }

    .wt-sidebar {
        gap: 10px;
        min-height: 0;
        overflow-y: auto;
        overflow-x: hidden;
        padding-right: 4px;
        scroll-behavior: auto;
    }

    .wt-sidebar::-webkit-scrollbar,
    .wt-chat-messages::-webkit-scrollbar,
    .wt-suggest-list::-webkit-scrollbar,
    .wt-search-results::-webkit-scrollbar {
        width: 7px;
    }

    .wt-sidebar::-webkit-scrollbar-track,
    .wt-chat-messages::-webkit-scrollbar-track,
    .wt-suggest-list::-webkit-scrollbar-track,
    .wt-search-results::-webkit-scrollbar-track {
        background: rgba(255, 255, 255, 0.04);
        border-radius: 6px;
    }

    .wt-sidebar::-webkit-scrollbar-thumb,
    .wt-chat-messages::-webkit-scrollbar-thumb,
    .wt-suggest-list::-webkit-scrollbar-thumb,
    .wt-search-results::-webkit-scrollbar-thumb {
        background: #5c5858;
        border-radius: 6px;
    }

    .wt-sidebar::-webkit-scrollbar-thumb:hover,
    .wt-chat-messages::-webkit-scrollbar-thumb:hover,
    .wt-suggest-list::-webkit-scrollbar-thumb:hover,
    .wt-search-results::-webkit-scrollbar-thumb:hover {
        background: #7c7878;
    }

    .wt-participants {
        gap: 5px;
    }

    .wt-participant {
        justify-content: space-between;
        align-items: center;
        font-size: 13px;
    }

    .wt-p-name {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        display: inline-flex;
        align-items: center;
        gap: 7px;
        min-width: 0;
    }

    .wt-p-text {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .wt-p-avatar,
    .wt-p-avatar-ph {
        width: 22px;
        height: 22px;
        border-radius: 50%;
        object-fit: cover;
        flex-shrink: 0;
    }

    .wt-p-avatar-ph {
        background: rgba(204, 46, 86, 0.25);
        color: #ff8ea8;
        font-size: 11px;
        font-weight: 700;
        display: inline-flex;
        align-items: center;
        justify-content: center;
    }

    .wt-msg-avatar {
        width: 16px;
        height: 16px;
        border-radius: 50%;
        object-fit: cover;
        flex-shrink: 0;
    }

    .wt-friend-avatar {
        width: 36px;
        height: 36px;
        border-radius: 50%;
        object-fit: cover;
        flex-shrink: 0;
    }

    .wt-in-room-badge {
        font-size: 11px;
        font-weight: 700;
        padding: 3px 8px;
        border-radius: 7px;
        background: rgba(82, 182, 40, 0.22);
        color: #8cf06c;
        white-space: nowrap;
    }

    .wt-muted {
        color: var(--third-text-color);
        font-size: 12px;
    }

    .wt-badge {
        font-size: 10px;
        font-weight: 700;
        padding: 2px 6px;
        border-radius: 6px;
        background: rgba(204, 46, 86, 0.22);
        color: #ff8ea8;
    }

    .wt-right-col {
        background: var(--alt-background-color);
        border-radius: 12px;
        padding: 12px;
        gap: 10px;
        min-height: 0;
        min-width: 0;
        overflow: hidden;
    }

    .wt-chat-messages-wrap {
        position: relative;
        flex: 1 1 0;
        min-height: 0;
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }

    .wt-chat-messages {
        flex: 1 1 0;
        min-height: 0;
        overflow-y: auto;
        overflow-x: hidden;
        gap: 8px;
        padding-right: 6px;
        scroll-behavior: auto;
    }

    .wt-scroll-down {
        position: absolute;
        right: 12px;
        bottom: 10px;
        width: 34px;
        height: 34px;
        border-radius: 50%;
        background: var(--slider-button-active-color, #cc2e56);
        color: #fff;
        font-weight: 800;
        font-size: 16px;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 3px 12px rgba(0, 0, 0, 0.5);
    }

    .wt-msg-system {
        flex-shrink: 0;
        font-size: 12px;
        color: var(--third-text-color);
        text-align: center;
        padding: 2px 6px;
        word-break: break-word;
    }

    .wt-msg {
        flex-shrink: 0;
        background: var(--background-color);
        border-radius: 10px;
        padding: 7px 10px;
        gap: 2px;
        max-width: 88%;
        align-self: flex-start;
        box-sizing: border-box;
    }

    .wt-msg-self {
        align-self: flex-end;
        background: rgba(204, 46, 86, 0.18);
    }

    .wt-msg-meta {
        justify-content: space-between;
        gap: 10px;
        font-size: 11px;
    }

    .wt-msg-sender {
        font-weight: 700;
        color: var(--secondary-text-color);
        display: inline-flex;
        align-items: center;
        gap: 6px;
    }

    .wt-msg-time {
        color: var(--third-text-color);
    }

    .wt-msg-text {
        font-size: 13px;
        white-space: pre-wrap;
        word-break: break-word;
    }

    .wt-chat-form {
        gap: 8px;
        flex-shrink: 0;
    }

    .wt-chat-input {
        flex: 1;
        min-width: 0;
        background: var(--background-color);
    }

    .wt-send-btn {
        height: 38px;
        padding: 0 14px;
        flex-shrink: 0;
        border-radius: 10px;
        background: var(--slider-button-active-color, #cc2e56);
        color: #fff;
        font-weight: 600;
        font-size: 13px;
    }

    /* Suggestions */
    .wt-suggest-panel {
        flex: 1 1 0;
        min-height: 0;
        gap: 8px;
        overflow: hidden;
    }

    .wt-search-row {
        gap: 8px;
        flex-shrink: 0;
    }

    .wt-search-btn {
        height: 38px;
        padding: 0 14px;
    }

    .wt-search-results {
        flex-shrink: 0;
        max-height: 170px;
        overflow-y: auto;
        gap: 6px;
        padding: 6px;
        border-radius: 10px;
        background: var(--background-color);
        border: 1px solid var(--alt-gray-background-color, #2c2828);
    }

    .wt-search-item {
        flex-shrink: 0;
        align-items: center;
        gap: 10px;
        padding: 4px;
        border-radius: 8px;
    }

    .wt-search-item:hover {
        background: var(--alt-background-color);
    }

    .wt-suggest-list {
        flex: 1 1 0;
        min-height: 0;
        overflow-y: auto;
        overflow-x: hidden;
        gap: 8px;
        padding-right: 4px;
        scroll-behavior: auto;
    }

    .wt-suggest-empty {
        text-align: center;
        color: var(--third-text-color);
        font-size: 13px;
        padding: 28px 16px;
        line-height: 1.5;
    }

    .wt-suggest-card {
        flex-shrink: 0;
        background: var(--background-color);
        border-radius: 10px;
        padding: 8px;
        gap: 10px;
        align-items: center;
    }

    .wt-s-poster {
        width: 44px;
        height: 62px;
        border-radius: 6px;
        object-fit: cover;
        flex-shrink: 0;
        background: var(--alt-background-color);
    }

    .wt-s-info {
        flex: 1;
        min-width: 0;
        gap: 3px;
    }

    .wt-s-title {
        font-size: 13px;
        font-weight: 700;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .wt-s-actions {
        gap: 6px;
        margin-top: 4px;
        align-items: center;
        flex-wrap: wrap;
    }

    .wt-vote-btn {
        font-size: 12px;
        font-weight: 700;
        padding: 4px 9px;
        border-radius: 8px;
        background: var(--alt-background-color);
        color: var(--main-text-color);
    }

    .wt-vote-active {
        background: rgba(82, 182, 40, 0.25);
        color: #8cf06c;
    }

    .wt-add-btn,
    .wt-play-s-btn {
        background: var(--slider-button-active-color, #cc2e56);
        color: #fff;
    }

    .wt-remove-btn {
        margin-left: auto;
        width: 26px;
        height: 26px;
        border-radius: 7px;
        color: var(--third-text-color);
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .wt-remove-btn:hover {
        background: rgba(190, 20, 20, 0.25);
        color: #ff8e8e;
    }

    .wt-tunnel-card {
        border: 1px solid rgba(82, 182, 40, 0.28);
    }

    .wt-tunnel-ok {
        color: #8cf06c;
    }

    .wt-tunnel-err {
        font-size: 11.5px;
        color: #ff9c9c;
        line-height: 1.35;
    }

    .wt-tunnel-check {
        align-items: flex-start;
        gap: 9px;
        padding: 10px 12px;
        border-radius: 10px;
        background: var(--alt-background-color);
        font-size: 13px;
        cursor: pointer;
    }

    .wt-tunnel-check input {
        margin-top: 3px;
        accent-color: var(--slider-button-active-color, #cc2e56);
    }
</style>
