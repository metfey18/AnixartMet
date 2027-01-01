<script>
    import { createEventDispatcher, onMount, onDestroy } from "svelte";
    import CloseIcon from "../../icons/close.svg";
    import Icon from "../elements/Icon.svelte";
    import AvatarFrame from "../profile/AvatarFrame.svelte";
    import { selectedAvatarFrame } from "../../avatarFrames.js";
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
        clearPendingWatchTogetherInvite,
    } from "../stores/watchTogetherStore.js";
    import { resolveRoomMedia } from "../../watchTogetherMedia.js";
    import { parseWtInvite, buildWtDeepLink } from "../../wtInvite.js";

    export let showed = true;

    const dispatch = createEventDispatcher();
    const NICK_KEY = "wt_nickname";
    const ADDR_KEY = "wt_last_address";
    const PORT_KEY = "wt_last_port";

    let tab = typeof window !== "undefined" && window.__ANIXARTMET_MOBILE__ ? "join" : "host"; // "host" | "join"
    let roomTab = "chat"; // "chat" | "suggestions" | "friends"
    let nickname = localStorage.getItem(NICK_KEY) || "";
    let selfLogin = "";
    let selfAvatar = window.anixSession?.avatar || "";
    let selfProfileId = window.anixSession?.id ?? null;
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
    let detectedClipboardInvite = null;
    let inviteBannerText = "";

    $: wt = $watchTogetherStore;
    $: if (wt?.pendingInvite && !wt.active) {
        const inv = wt.pendingInvite;
        tab = "join";
        joinAddress = inv.address;
        joinCode = inv.roomCode;
        inviteBannerText = `Приглашение из ссылки готово (#${inv.roomCode}) — нажмите «Подключиться к комнате».`;
        detectedClipboardInvite = null;
        localError = null;
        clearPendingWatchTogetherInvite();
    }
    $: effectiveSelfFrame = $selectedAvatarFrame || "none";
    $: effectiveSelfAvatar = selfAvatar || window.anixSession?.avatar || "";
    $: sortedSuggestions = [...(wt.suggestions || [])].sort(
        (a, b) => (b.votes?.length || 0) - (a.votes?.length || 0) || (b.addedAt || 0) - (a.addedAt || 0)
    );
    $: bufferingText = wt.buffering?.length
        ? `${wt.buffering.map((b) => b.name).join(", ")} буферизует...`
        : "";

    function getParticipantFrame(p) {
        if (!p) return "none";
        if (p.id === wt.selfId) return effectiveSelfFrame;
        return p.frame || "none";
    }

    function getParticipantAvatar(p) {
        if (!p) return "";
        if (p.id === wt.selfId) return p.avatar || effectiveSelfAvatar;
        return p.avatar || "";
    }

    function getMessageMeta(msg) {
        const p = (wt.participants || []).find((u) => u.id === msg.senderId);
        const avatar = msg.senderId === wt.selfId
            ? (effectiveSelfAvatar || p?.avatar || msg.senderAvatar || "")
            : (p?.avatar || msg.senderAvatar || "");
        const frame = msg.senderId === wt.selfId
            ? effectiveSelfFrame
            : (p?.frame || msg.senderFrame || "none");
        return { avatar, frame, profileId: p?.profileId ?? null };
    }

    function openProfileIfKnown(profileId) {
        if (!profileId || !window.updateViewportComponent) return;
        window.updateViewportComponent(9, profileId);
        close();
    }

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
        const parsed = parseWtInvite(joinAddress);
        if (parsed) {
            joinAddress = parsed.address;
            joinCode = parsed.roomCode;
            detectedClipboardInvite = null;
            inviteBannerText = `Распознано приглашение (#${parsed.roomCode}).`;
            localError = null;
        }
    }

    async function checkClipboardForInvite() {
        if (wt.active || !navigator.clipboard?.readText) return;
        try {
            const text = await navigator.clipboard.readText();
            const parsed = parseWtInvite(text);
            if (!parsed) {
                detectedClipboardInvite = null;
                return;
            }
            if (parsed.address === joinAddress.trim() && parsed.roomCode === joinCode.trim().toUpperCase()) {
                detectedClipboardInvite = null;
                return;
            }
            detectedClipboardInvite = parsed;
        } catch {
            detectedClipboardInvite = null;
        }
    }

    function applyInvite(parsed, label = "Приглашение подставлено") {
        if (!parsed) return;
        tab = "join";
        joinAddress = parsed.address;
        joinCode = parsed.roomCode;
        detectedClipboardInvite = null;
        inviteBannerText = `${label} (#${parsed.roomCode}) — нажмите «Подключиться к комнате».`;
        localError = null;
    }

    async function onPasteInviteFromClipboard() {
        localError = null;
        if (!navigator.clipboard?.readText) {
            localError = "Буфер обмена недоступен — вставьте ссылку вручную в поле «Адрес хоста».";
            return;
        }
        try {
            const text = await navigator.clipboard.readText();
            const parsed = parseWtInvite(text);
            if (!parsed) {
                localError = "В буфере обмена не найдено приглашение (нужен формат https://...#КОД, IP:PORT#КОД или anixartmet://...).";
                return;
            }
            applyInvite(parsed, "Приглашение из буфера");
        } catch {
            localError = "Не удалось прочитать буфер обмена — вставьте ссылку вручную.";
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

    function getTunnelDeepLink() {
        return wt.tunnel?.url ? buildWtDeepLink(wt.tunnel.url, wt.roomCode) : "";
    }

    function getDeepLinkInvite(addr) {
        return buildWtDeepLink(`${addr}:${wt.port}`, wt.roomCode);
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
            const name = nickname.trim() || selfLogin || "Хост";
            localStorage.setItem(NICK_KEY, name);
            localStorage.setItem(PORT_KEY, String(port || 48123));
            await hostWatchTogetherRoom({
                name,
                port: Number(port || 48123),
                avatar: effectiveSelfAvatar,
                frame: effectiveSelfFrame,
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
            const name = nickname.trim() || selfLogin || "Гость";
            localStorage.setItem(NICK_KEY, name);
            localStorage.setItem(ADDR_KEY, joinAddress.trim());
            await joinWatchTogetherRoom({
                address: joinAddress.trim(),
                roomCode: joinCode.trim(),
                name,
                avatar: effectiveSelfAvatar,
                frame: effectiveSelfFrame,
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
                if (res?.profile?.login) {
                    selfLogin = res.profile.login;
                    if (!nickname) nickname = res.profile.login;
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
        if (!wt.active) {
            checkClipboardForInvite();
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
            <div class="wt-glow-top"></div>

            <div class="wt-header flex-row">
                <div class="wt-header-brand flex-row">
                    <div class="wt-brand-icon" aria-hidden="true">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                            <rect x="2.5" y="4.5" width="19" height="13" rx="3" stroke="currentColor" stroke-width="1.8" />
                            <path d="M10 8.5L15 11L10 13.5V8.5Z" fill="currentColor" />
                            <path d="M8 20H16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
                        </svg>
                    </div>
                    <div class="wt-header-left flex-column">
                        <span class="wt-title">Совместный просмотр</span>
                        {#if wt.active}
                            <span class="wt-subtitle">
                                <span class="wt-status-pill">
                                    <span class="wt-dot-online"></span>
                                    {wt.mode === "host" ? "Вы хост" : "Подключено"}
                                </span>
                                <span class="wt-sub-sep">·</span>
                                <span class="wt-sub-code">#{wt.roomCode}</span>
                                {#if wt.mode === "guest" && wt.rttMs !== null}
                                    <span class="wt-rtt-chip">{wt.rttMs} мс</span>
                                {/if}
                            </span>
                        {:else}
                            <span class="wt-subtitle">Смотрите аниме синхронно с друзьями</span>
                        {/if}
                    </div>
                </div>
                <button class="wt-close-btn" onclick={close} aria-label="Закрыть">
                    <Icon src={CloseIcon} varColor="--main-text-color" size={{ width: 15, height: 15 }} />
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
                        <div class="wt-card wt-code-card flex-column">
                            <span class="wt-label">Код комнаты</span>
                            <div class="wt-copy-row flex-row">
                                <span class="wt-code">{wt.roomCode}</span>
                                <button
                                    class="wt-mini-btn wt-accent-soft"
                                    onclick={() => copyValue(wt.roomCode, "code")}
                                >
                                    {copiedText === "code" ? "✓ Готово" : "Копировать"}
                                </button>
                            </div>
                        </div>

                        {#if wt.mode === "host"}
                            <div class="wt-card wt-tunnel-card flex-column">
                                <span class="wt-label">🌐 Временный сервер</span>
                                {#if wt.tunnel?.status === "ready" && wt.tunnel?.url}
                                    <div class="wt-addr-row flex-row">
                                        <div class="flex-column wt-addr-info">
                                            <span class="wt-addr-val wt-tunnel-ok">{wt.tunnel.url}</span>
                                            <span class="wt-addr-label">Без VPN · закроется сам</span>
                                        </div>
                                        <div class="wt-btn-group flex-row">
                                            <button
                                                class="wt-mini-btn wt-add-btn"
                                                title="Скопировать строку (https://...#КОД)"
                                                onclick={() => copyValue(getTunnelInvite(), "tunnel")}
                                            >
                                                {copiedText === "tunnel" ? "✓" : "Инвайт"}
                                            </button>
                                            <button
                                                class="wt-mini-btn"
                                                title="Скопировать кликабельную ссылку anixartmet:// (откроет приложение сразу)"
                                                onclick={() => copyValue(getTunnelDeepLink(), "tunnel-link")}
                                            >
                                                {copiedText === "tunnel-link" ? "✓" : "Ссылка"}
                                            </button>
                                        </div>
                                    </div>
                                    <button class="wt-mini-btn" disabled={tunnelBusy} onclick={onStopTunnel}>
                                        Выключить сервер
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
                                            Публичный адрес (Cloudflare Tunnel), чтобы друзья подключились без VPN.
                                        </span>
                                    {/if}
                                    <button
                                        class="wt-mini-btn wt-add-btn"
                                        disabled={tunnelBusy}
                                        onclick={onStartTunnel}
                                    >
                                        {wt.tunnel?.status === "error" ? "Повторить запуск" : "Поднять сервер"}
                                    </button>
                                {/if}
                            </div>

                            <div class="wt-card flex-column">
                                <span class="wt-label">Адреса (порт {wt.port})</span>
                                {#if (wt.addresses?.length ? wt.addresses : detectedAddresses).length > 0}
                                    {#each wt.addresses?.length ? wt.addresses : detectedAddresses as addr}
                                        <div class="wt-addr-pill flex-row">
                                            <div class="flex-column wt-addr-info">
                                                <span class="wt-addr-val">{addr.address}:{wt.port}</span>
                                                <span class="wt-addr-label">{addr.label}</span>
                                            </div>
                                            <div class="wt-btn-group flex-row">
                                                <button
                                                    class="wt-mini-btn"
                                                    title="Скопировать приглашение (IP:PORT#КОД)"
                                                    onclick={() =>
                                                        copyValue(getInviteString(addr.address), addr.address)}
                                                >
                                                    {copiedText === addr.address ? "✓" : "Инвайт"}
                                                </button>
                                                <button
                                                    class="wt-mini-btn"
                                                    title="Скопировать ссылку anixartmet://"
                                                    onclick={() =>
                                                        copyValue(getDeepLinkInvite(addr.address), `lnk-${addr.address}`)}
                                                >
                                                    {copiedText === `lnk-${addr.address}` ? "✓" : "Ссылка"}
                                                </button>
                                            </div>
                                        </div>
                                    {/each}
                                {:else}
                                    <span class="wt-hint">Не удалось определить IP автоматически.</span>
                                {/if}
                            </div>
                        {/if}

                        <div class="wt-card flex-column">
                            <div class="wt-card-head flex-row">
                                <span class="wt-label">Участники</span>
                                <span class="wt-count-chip">{wt.participants.length}</span>
                            </div>
                            <div class="wt-participants flex-column">
                                {#each wt.participants as p (p.id)}
                                    {@const pAvatar = getParticipantAvatar(p)}
                                    {@const pFrame = getParticipantFrame(p)}
                                    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
                                    <div
                                        class="wt-participant flex-row"
                                        class:wt-participant-link={Boolean(p.profileId)}
                                        onclick={() => openProfileIfKnown(p.profileId)}
                                        title={p.profileId ? `Открыть профиль ${p.name}` : p.name}
                                    >
                                        <div class="wt-av-wrap wt-av-38">
                                            {#if pAvatar}
                                                <img src={pAvatar} alt={p.name} class="wt-av-img" />
                                            {:else}
                                                <span class="wt-av-ph">{(p.name || "?")[0].toUpperCase()}</span>
                                            {/if}
                                            <AvatarFrame frameId={pFrame} />
                                        </div>
                                        <div class="wt-p-meta flex-column">
                                            <span class="wt-p-name">
                                                <span class="wt-p-text">{p.name}</span>
                                                {#if p.id === wt.selfId}
                                                    <span class="wt-you-tag">вы</span>
                                                {/if}
                                            </span>
                                            <span class="wt-p-sub">
                                                {#if p.isHost}
                                                    Хост комнаты
                                                {:else if p.profileId}
                                                    Anixart аккаунт
                                                {:else}
                                                    Участник
                                                {/if}
                                            </span>
                                        </div>
                                        {#if p.isHost}
                                            <span class="wt-badge">★</span>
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
                        <div class="wt-tabs wt-room-tabs flex-row">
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
                                            {@const meta = getMessageMeta(msg)}
                                            {@const isSelf = msg.senderId === wt.selfId}
                                            <div class="wt-msg-row flex-row" class:wt-msg-row-self={isSelf}>
                                                <div class="wt-av-wrap wt-av-32">
                                                    {#if meta.avatar}
                                                        <img src={meta.avatar} alt={msg.senderName} class="wt-av-img" />
                                                    {:else}
                                                        <span class="wt-av-ph wt-av-ph-sm">{(msg.senderName || "?")[0].toUpperCase()}</span>
                                                    {/if}
                                                    <AvatarFrame frameId={meta.frame} />
                                                </div>
                                                <div class="wt-msg flex-column" class:wt-msg-self={isSelf}>
                                                    <div class="wt-msg-meta flex-row">
                                                        <span class="wt-msg-sender">{msg.senderName}</span>
                                                        <span class="wt-msg-time">{formatTime(msg.timestamp)}</span>
                                                    </div>
                                                    <span class="wt-msg-text">{msg.text}</span>
                                                </div>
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
                                    Нажмите <b>«Инвайт»</b> (строка для вставки) или <b>«Ссылка»</b> (<code>anixartmet://</code> — сразу откроет комнату у друга с установленным AnixartMet).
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
                                            {@const roomPeer = wt.participants.find((p) => p.profileId === friend.id)}
                                            {@const inRoom = Boolean(roomPeer)}
                                            {@const primaryAddr = (wt.addresses?.length ? wt.addresses : detectedAddresses)[0]?.address}
                                            {@const friendInvite = wt.tunnel?.url ? getTunnelInvite() : (primaryAddr ? getInviteString(primaryAddr) : "")}
                                            {@const friendDeepLink = wt.tunnel?.url ? getTunnelDeepLink() : (primaryAddr ? getDeepLinkInvite(primaryAddr) : "")}
                                            <div class="wt-suggest-card wt-friend-card flex-row">
                                                <div class="wt-av-wrap wt-av-40">
                                                    {#if friend.avatar}
                                                        <img class="wt-av-img" src={friend.avatar} alt={friend.login} />
                                                    {:else}
                                                        <span class="wt-av-ph">{(friend.login || "?")[0].toUpperCase()}</span>
                                                    {/if}
                                                    {#if inRoom}
                                                        <AvatarFrame frameId={getParticipantFrame(roomPeer)} />
                                                    {/if}
                                                    {#if friend.is_online || inRoom}
                                                        <span class="wt-friend-dot" class:wt-dot-inroom={inRoom}></span>
                                                    {/if}
                                                </div>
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
                                                    <div class="wt-btn-group flex-row">
                                                        <button
                                                            type="button"
                                                            class="wt-mini-btn wt-add-btn"
                                                            onclick={() => copyValue(friendInvite, `fr-${friend.id}`)}
                                                        >
                                                            {copiedText === `fr-${friend.id}` ? "✓" : "Инвайт"}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            class="wt-mini-btn"
                                                            title="Скопировать ссылку anixartmet://"
                                                            onclick={() => copyValue(friendDeepLink, `frl-${friend.id}`)}
                                                        >
                                                            {copiedText === `frl-${friend.id}` ? "✓" : "Ссылка"}
                                                        </button>
                                                    </div>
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
                    <!-- Account Identity Card with live avatar, frame & nickname -->
                    <div class="wt-identity-card flex-row">
                        <div class="wt-av-wrap wt-av-58">
                            {#if effectiveSelfAvatar}
                                <img src={effectiveSelfAvatar} alt={nickname || selfLogin || "Аватар"} class="wt-av-img" />
                            {:else}
                                <span class="wt-av-ph wt-av-ph-lg">{(nickname || selfLogin || "Г")[0].toUpperCase()}</span>
                            {/if}
                            <AvatarFrame frameId={effectiveSelfFrame} />
                        </div>
                        <div class="wt-identity-info flex-column">
                            <div class="wt-identity-top flex-row">
                                <span class="wt-identity-tag" class:wt-identity-anix={Boolean(selfProfileId)}>
                                    {selfProfileId ? "Аккаунт Anixart" : "Гостевой профиль"}
                                </span>
                                {#if selfLogin}
                                    <span class="wt-identity-login">@{selfLogin}</span>
                                {/if}
                            </div>
                            <label class="wt-label wt-label-tight" for="wt-nick">Имя в комнате</label>
                            <input
                                id="wt-nick"
                                class="wt-input wt-nick-input"
                                type="text"
                                maxlength="32"
                                placeholder={selfLogin || "Например, Артём"}
                                bind:value={nickname}
                            />
                        </div>
                    </div>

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
                                checkClipboardForInvite();
                            }}
                        >
                            Войти в комнату
                        </button>
                    </div>

                    {#if tab === "host"}
                        <div class="wt-host-grid">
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
                                <span class="wt-hint">
                                    Паузой, перемоткой и выбором серии могут управлять все участники комнаты.
                                </span>
                            </div>

                            {#if detectedAddresses.length > 0}
                                <div class="wt-card flex-column wt-addr-card">
                                    <span class="wt-label">Доступные адреса</span>
                                    {#each detectedAddresses as addr}
                                        <button
                                            type="button"
                                            class="wt-addr-pill wt-addr-btn flex-row"
                                            title="Нажмите, чтобы скопировать"
                                            onclick={() => copyValue(`${addr.address}:${port || 48123}`, `pre-${addr.address}`)}
                                        >
                                            <span class="wt-addr-val">{addr.address}:{port || 48123}</span>
                                            <span class="wt-addr-label">
                                                {copiedText === `pre-${addr.address}` ? "✓ Скопировано" : addr.label}
                                            </span>
                                        </button>
                                    {/each}
                                </div>
                            {/if}
                        </div>

                        <label class="wt-tunnel-check flex-row">
                            <input type="checkbox" bind:checked={autoStartTunnel} />
                            <div class="flex-column" style="gap: 2px;">
                                <span class="wt-tunnel-check-title">🌐 Временный сервер для интернета (без VPN)</span>
                                <span class="wt-hint">Поднимет публичный адрес (Cloudflare Tunnel) и закроется сам при выходе из комнаты.</span>
                            </div>
                        </label>

                        <button class="wt-primary-btn wt-cta-btn" disabled={busy} onclick={onHost}>
                            {busy ? "Запуск сервера..." : "Создать комнату"}
                        </button>
                    {:else}
                        {#if inviteBannerText}
                            <div class="wt-invite-banner flex-row">
                                <span>{inviteBannerText}</span>
                                <button type="button" class="wt-mini-btn" onclick={() => (inviteBannerText = "")}>×</button>
                            </div>
                        {:else if detectedClipboardInvite}
                            <div class="wt-invite-banner flex-row">
                                <span class="wt-invite-banner-text">
                                    В буфере найдено приглашение: <b>{detectedClipboardInvite.address}</b> #{detectedClipboardInvite.roomCode}
                                </span>
                                <button
                                    type="button"
                                    class="wt-mini-btn wt-add-btn"
                                    onclick={() => applyInvite(detectedClipboardInvite, "Подставлено из буфера")}
                                >
                                    Подставить
                                </button>
                            </div>
                        {/if}

                        <div class="wt-field flex-column">
                            <div class="wt-field-head flex-row">
                                <label class="wt-label" for="wt-addr">Адрес хоста или ссылка временного сервера</label>
                                <button
                                    type="button"
                                    class="wt-mini-btn wt-paste-btn"
                                    onclick={onPasteInviteFromClipboard}
                                >
                                    Вставить из буфера
                                </button>
                            </div>
                            <input
                                id="wt-addr"
                                class="wt-input"
                                type="text"
                                placeholder="https://xxxx.trycloudflare.com#КОД, IP:PORT#КОД или anixartmet://..."
                                bind:value={joinAddress}
                                oninput={onAddressInput}
                            />
                            <span class="wt-hint">
                                Вставьте всю строку целиком (включая <b>#КОД</b>) — адрес и код комнаты разделятся автоматически.
                            </span>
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
                            class="wt-primary-btn wt-cta-btn"
                            disabled={busy || !joinAddress.trim() || !joinCode.trim()}
                            onclick={onJoin}
                        >
                            {busy ? "Подключение..." : "Подключиться к комнате"}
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
        background: rgba(6, 6, 10, 0.72);
        backdrop-filter: blur(8px);
        z-index: 60;
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .wt-modal {
        position: relative;
        width: 860px;
        max-width: calc(100vw - 56px);
        max-height: calc(100vh - 54px);
        background: linear-gradient(180deg, rgba(22, 21, 31, 0.97), rgba(13, 13, 18, 0.985));
        border: 1px solid rgba(255, 255, 255, 0.11);
        border-radius: 20px;
        padding: 20px 24px;
        box-sizing: border-box;
        gap: 14px;
        overflow: hidden;
        color: #f2f0f7;
        box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
    }

    .wt-glow-top {
        position: absolute;
        top: -90px;
        left: -70px;
        width: 340px;
        height: 220px;
        background: radial-gradient(ellipse, rgba(var(--accent-rgb), 0.18), transparent 70%);
        pointer-events: none;
        z-index: 0;
    }

    .wt-modal > :not(.wt-glow-top) {
        position: relative;
        z-index: 1;
    }

    .wt-modal-active {
        height: min(670px, calc(100vh - 54px));
    }

    .wt-header {
        justify-content: space-between;
        align-items: center;
        flex-shrink: 0;
    }

    .wt-header-brand {
        align-items: center;
        gap: 12px;
    }

    .wt-brand-icon {
        width: 40px;
        height: 40px;
        border-radius: 12px;
        background: rgba(var(--accent-rgb), 0.16);
        border: 1px solid rgba(var(--accent-rgb), 0.35);
        color: var(--accent-soft-hex);
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
    }

    .wt-header-left {
        gap: 2px;
    }

    .wt-title {
        font-size: 19px;
        font-weight: 800;
        letter-spacing: -0.01em;
    }

    .wt-subtitle {
        font-size: 12.5px;
        color: rgba(214, 210, 228, 0.72);
        display: flex;
        align-items: center;
        gap: 7px;
    }

    .wt-status-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 1.5px 8px;
        border-radius: 99px;
        background: rgba(46, 204, 113, 0.15);
        border: 1px solid rgba(46, 204, 113, 0.35);
        color: #6ef0a4;
        font-size: 11px;
        font-weight: 700;
    }

    .wt-dot-online {
        width: 6.5px;
        height: 6.5px;
        border-radius: 50%;
        background: #2ecc71;
        box-shadow: 0 0 8px rgba(46, 204, 113, 0.85);
        display: inline-block;
    }

    .wt-sub-sep {
        opacity: 0.45;
    }

    .wt-sub-code {
        font-weight: 700;
        letter-spacing: 0.08em;
        color: #f4f2f8;
    }

    .wt-rtt-chip {
        font-size: 11px;
        font-weight: 700;
        color: #7ee3a2;
        background: rgba(46, 204, 113, 0.14);
        padding: 1px 7px;
        border-radius: 6px;
    }

    .wt-close-btn {
        width: 34px;
        height: 34px;
        border-radius: 10px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: rgba(255, 255, 255, 0.06);
        border: 1px solid rgba(255, 255, 255, 0.08);
        transition: background 0.15s ease;
    }

    .wt-close-btn:hover {
        background: rgba(var(--accent-rgb), 0.25);
        border-color: rgba(var(--accent-rgb), 0.4);
    }

    .wt-error {
        flex-shrink: 0;
        background: rgba(235, 50, 75, 0.14);
        border: 1px solid rgba(235, 50, 75, 0.4);
        color: #ff9aab;
        padding: 9px 13px;
        border-radius: 11px;
        font-size: 13px;
    }

    .wt-buffering-bar {
        flex-shrink: 0;
        font-size: 12px;
        color: #ffd57a;
        background: rgba(245, 158, 11, 0.14);
        border: 1px solid rgba(245, 158, 11, 0.35);
        padding: 6px 12px;
        border-radius: 10px;
    }

    /* Avatar wrapper supporting frames cleanly */
    .wt-av-wrap {
        position: relative;
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: visible;
    }

    .wt-av-32 { width: 32px; height: 32px; }
    .wt-av-38 { width: 38px; height: 38px; }
    .wt-av-40 { width: 40px; height: 40px; }
    .wt-av-58 { width: 58px; height: 58px; }

    .wt-av-img,
    .wt-av-ph {
        width: 100%;
        height: 100%;
        border-radius: 50%;
        object-fit: cover;
        display: block;
    }

    .wt-av-ph {
        background: linear-gradient(135deg, rgba(var(--accent-rgb), 0.35), rgba(139, 92, 246, 0.35));
        color: #fff;
        font-size: 15px;
        font-weight: 800;
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .wt-av-ph-sm { font-size: 13px; }
    .wt-av-ph-lg { font-size: 22px; }

    /* Setup identity hero card */
    .wt-identity-card {
        align-items: center;
        gap: 18px;
        padding: 16px 18px;
        border-radius: 16px;
        background: rgba(255, 255, 255, 0.035);
        border: 1px solid rgba(255, 255, 255, 0.09);
    }

    .wt-identity-info {
        flex: 1;
        min-width: 0;
        gap: 5px;
    }

    .wt-identity-top {
        align-items: center;
        gap: 8px;
        margin-bottom: 2px;
    }

    .wt-identity-tag {
        font-size: 10.5px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        padding: 2px 8px;
        border-radius: 99px;
        background: rgba(255, 255, 255, 0.09);
        color: rgba(232, 228, 242, 0.85);
    }

    .wt-identity-anix {
        background: rgba(var(--accent-rgb), 0.16);
        border: 1px solid rgba(var(--accent-rgb), 0.35);
        color: var(--accent-soft-hex);
    }

    .wt-identity-login {
        font-size: 12.5px;
        color: rgba(206, 202, 222, 0.72);
        font-weight: 600;
    }

    .wt-label-tight {
        margin-top: 2px;
    }

    .wt-nick-input {
        height: 36px;
        background: rgba(8, 8, 13, 0.65);
    }

    .wt-tabs {
        gap: 6px;
        padding: 4px;
        border-radius: 13px;
        background: rgba(8, 8, 13, 0.55);
        border: 1px solid rgba(255, 255, 255, 0.07);
        flex-shrink: 0;
    }

    .wt-room-tabs {
        background: rgba(8, 8, 13, 0.45);
    }

    .wt-tab {
        flex: 1;
        height: 36px;
        border-radius: 9px;
        background: transparent;
        color: rgba(214, 210, 228, 0.68);
        font-weight: 600;
        font-size: 13.5px;
        transition: background 0.16s ease, color 0.16s ease;
    }

    .wt-tab:hover:not(.wt-tab-active) {
        background: rgba(255, 255, 255, 0.05);
        color: #fff;
    }

    .wt-tab-sm {
        height: 32px;
        font-size: 12.5px;
    }

    .wt-tab-active {
        background: linear-gradient(135deg, var(--accent-color), #d42b5b);
        color: #fff;
        box-shadow: 0 4px 14px rgba(var(--accent-rgb), 0.3);
    }

    .wt-setup {
        gap: 13px;
        overflow-y: auto;
        padding-right: 2px;
    }

    .wt-host-grid {
        display: grid;
        grid-template-columns: 200px 1fr;
        gap: 12px;
        align-items: start;
    }

    .wt-field {
        gap: 6px;
    }

    .wt-label {
        font-size: 11px;
        font-weight: 700;
        color: rgba(186, 182, 204, 0.72);
        text-transform: uppercase;
        letter-spacing: 0.06em;
    }

    .wt-input {
        height: 38px;
        border-radius: 10px;
        border: 1px solid rgba(255, 255, 255, 0.1);
        background: rgba(8, 8, 13, 0.55);
        color: #f4f2f8;
        padding: 0 12px;
        font-size: 13.5px;
        box-sizing: border-box;
        transition: border-color 0.15s ease;
    }

    .wt-input:focus {
        border-color: rgba(var(--accent-rgb), 0.65);
        outline: none;
    }

    .wt-code-input {
        text-transform: uppercase;
        letter-spacing: 0.2em;
        font-weight: 800;
    }

    .wt-card {
        background: rgba(255, 255, 255, 0.032);
        border: 1px solid rgba(255, 255, 255, 0.075);
        border-radius: 14px;
        padding: 12px;
        gap: 8px;
        flex-shrink: 0;
    }

    .wt-card-head {
        justify-content: space-between;
        align-items: center;
    }

    .wt-count-chip {
        font-size: 11px;
        font-weight: 700;
        padding: 1px 7px;
        border-radius: 99px;
        background: rgba(255, 255, 255, 0.08);
        color: rgba(232, 228, 244, 0.85);
    }

    .wt-code-card {
        background: linear-gradient(135deg, rgba(var(--accent-rgb), 0.1), rgba(139, 92, 246, 0.06));
        border-color: rgba(var(--accent-rgb), 0.25);
    }

    .wt-copy-row {
        justify-content: space-between;
        align-items: center;
        gap: 8px;
    }

    .wt-code {
        font-size: 22px;
        font-weight: 800;
        letter-spacing: 0.16em;
        color: #fff;
    }

    .wt-addr-card {
        gap: 6px;
    }

    .wt-addr-pill {
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        padding: 7px 9px;
        border-radius: 9px;
        background: rgba(8, 8, 13, 0.45);
        border: 1px solid rgba(255, 255, 255, 0.06);
    }

    .wt-addr-btn {
        width: 100%;
        cursor: pointer;
        text-align: left;
        transition: background 0.15s ease, border-color 0.15s ease;
    }

    .wt-addr-btn:hover {
        background: rgba(255, 255, 255, 0.06);
        border-color: rgba(255, 255, 255, 0.14);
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
        font-size: 12.5px;
        font-weight: 700;
        color: #f0eef7;
        word-break: break-all;
    }

    .wt-addr-label {
        font-size: 11px;
        color: rgba(182, 178, 200, 0.68);
    }

    .wt-media-title {
        font-size: 13.5px;
        font-weight: 700;
        color: #fff;
    }

    .wt-hint {
        font-size: 12px;
        color: rgba(182, 178, 200, 0.72);
        line-height: 1.4;
    }

    .wt-mini-btn {
        background: rgba(255, 255, 255, 0.08);
        border: 1px solid rgba(255, 255, 255, 0.08);
        color: #f2f0f7;
        border-radius: 8px;
        padding: 5px 10px;
        font-size: 11.5px;
        font-weight: 600;
        white-space: nowrap;
        transition: background 0.15s ease;
    }

    .wt-mini-btn:hover:not(:disabled) {
        background: rgba(255, 255, 255, 0.15);
    }

    .wt-mini-btn:disabled {
        opacity: 0.55;
        cursor: default;
    }

    .wt-accent-soft {
        background: rgba(var(--accent-rgb), 0.2);
        border-color: rgba(var(--accent-rgb), 0.35);
        color: var(--accent-soft-hex);
    }

    .wt-primary-btn {
        height: 40px;
        border-radius: 11px;
        background: linear-gradient(135deg, var(--accent-color), var(--accent-hover));
        color: #fff;
        font-weight: 700;
        font-size: 14px;
        flex-shrink: 0;
        box-shadow: 0 6px 20px rgba(var(--accent-rgb), 0.28);
        transition: filter 0.15s ease, transform 0.12s ease;
    }

    .wt-cta-btn {
        height: 42px;
        font-size: 14.5px;
    }

    .wt-primary-btn:hover:not(:disabled) {
        filter: brightness(1.08);
        transform: translateY(-1px);
    }

    .wt-primary-btn:disabled {
        opacity: 0.55;
        cursor: default;
    }

    .wt-danger-btn {
        height: 36px;
        border-radius: 10px;
        background: rgba(220, 40, 60, 0.16);
        border: 1px solid rgba(220, 40, 60, 0.3);
        color: #ff96a3;
        font-weight: 600;
        font-size: 12.5px;
        flex-shrink: 0;
        transition: background 0.15s ease;
    }

    .wt-danger-btn:hover:not(:disabled) {
        background: rgba(220, 40, 60, 0.28);
    }

    .wt-active-grid {
        display: grid;
        grid-template-columns: 286px 1fr;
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
    }

    .wt-participants {
        gap: 8px;
        padding-top: 4px;
    }

    .wt-participant {
        align-items: center;
        gap: 11px;
        padding: 8px 10px;
        border-radius: 12px;
        background: rgba(8, 8, 13, 0.45);
        border: 1px solid rgba(255, 255, 255, 0.06);
        overflow: visible;
        transition: background 0.15s ease, border-color 0.15s ease;
    }

    .wt-participant-link {
        cursor: pointer;
    }

    .wt-participant-link:hover {
        background: rgba(255, 255, 255, 0.07);
        border-color: rgba(var(--accent-rgb), 0.3);
    }

    .wt-p-meta {
        flex: 1;
        min-width: 0;
        gap: 1px;
    }

    .wt-p-name {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 13px;
        font-weight: 700;
        color: #f4f2f9;
        min-width: 0;
    }

    .wt-p-text {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .wt-you-tag {
        font-size: 10px;
        font-weight: 700;
        padding: 0 5px;
        border-radius: 5px;
        background: rgba(255, 255, 255, 0.1);
        color: rgba(226, 222, 240, 0.8);
        flex-shrink: 0;
    }

    .wt-p-sub {
        font-size: 11px;
        color: rgba(176, 172, 194, 0.65);
    }

    .wt-badge {
        font-size: 12px;
        font-weight: 800;
        width: 24px;
        height: 24px;
        border-radius: 7px;
        background: rgba(var(--accent-rgb), 0.2);
        border: 1px solid rgba(var(--accent-rgb), 0.35);
        color: var(--accent-soft-hex);
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
    }

    .wt-right-col {
        background: rgba(255, 255, 255, 0.025);
        border: 1px solid rgba(255, 255, 255, 0.075);
        border-radius: 14px;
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
        gap: 10px;
        padding: 8px 8px 8px 8px;
    }

    .wt-scroll-down {
        position: absolute;
        right: 12px;
        bottom: 10px;
        width: 34px;
        height: 34px;
        border-radius: 50%;
        background: var(--accent-color);
        color: #fff;
        font-weight: 800;
        font-size: 16px;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.5);
    }

    .wt-msg-system {
        flex-shrink: 0;
        font-size: 11.5px;
        color: rgba(182, 178, 200, 0.72);
        text-align: center;
        padding: 3px 10px;
        border-radius: 99px;
        background: rgba(255, 255, 255, 0.04);
        align-self: center;
        max-width: 92%;
        word-break: break-word;
    }

    .wt-msg-row {
        flex-shrink: 0;
        align-items: flex-end;
        gap: 10px;
        max-width: 92%;
        align-self: flex-start;
        overflow: visible;
    }

    .wt-msg-row-self {
        flex-direction: row-reverse;
        align-self: flex-end;
    }

    .wt-msg {
        background: rgba(255, 255, 255, 0.065);
        border: 1px solid rgba(255, 255, 255, 0.07);
        border-radius: 12px 12px 12px 4px;
        padding: 7px 11px;
        gap: 2px;
        box-sizing: border-box;
        min-width: 0;
    }

    .wt-msg-self {
        background: rgba(var(--accent-rgb), 0.2);
        border-color: rgba(var(--accent-rgb), 0.3);
        border-radius: 12px 12px 4px 12px;
    }

    .wt-msg-meta {
        justify-content: space-between;
        gap: 12px;
        font-size: 11px;
    }

    .wt-msg-sender {
        font-weight: 700;
        color: #fff;
    }

    .wt-msg-time {
        color: rgba(190, 186, 208, 0.58);
    }

    .wt-msg-text {
        font-size: 13px;
        line-height: 1.4;
        white-space: pre-wrap;
        word-break: break-word;
        color: #f4f2f8;
    }

    .wt-chat-form {
        gap: 8px;
        flex-shrink: 0;
    }

    .wt-chat-input {
        flex: 1;
        min-width: 0;
    }

    .wt-send-btn {
        height: 38px;
        padding: 0 16px;
        flex-shrink: 0;
        border-radius: 10px;
        background: linear-gradient(135deg, var(--accent-color), var(--accent-hover));
        color: #fff;
        font-weight: 700;
        font-size: 13px;
    }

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
        border-radius: 11px;
        background: rgba(8, 8, 13, 0.65);
        border: 1px solid rgba(255, 255, 255, 0.08);
    }

    .wt-search-item {
        flex-shrink: 0;
        align-items: center;
        gap: 10px;
        padding: 4px;
        border-radius: 8px;
    }

    .wt-search-item:hover {
        background: rgba(255, 255, 255, 0.06);
    }

    .wt-suggest-list {
        flex: 1 1 0;
        min-height: 0;
        overflow-y: auto;
        overflow-x: hidden;
        gap: 8px;
        padding: 4px 4px 4px 2px;
    }

    .wt-suggest-empty {
        text-align: center;
        color: rgba(182, 178, 200, 0.68);
        font-size: 13px;
        padding: 28px 16px;
        line-height: 1.5;
    }

    .wt-suggest-card {
        flex-shrink: 0;
        background: rgba(8, 8, 13, 0.45);
        border: 1px solid rgba(255, 255, 255, 0.07);
        border-radius: 12px;
        padding: 9px 10px;
        gap: 12px;
        align-items: center;
    }

    .wt-friend-card {
        padding: 10px 12px;
        overflow: visible;
    }

    .wt-friend-dot {
        position: absolute;
        right: -1px;
        bottom: -1px;
        width: 11px;
        height: 11px;
        border-radius: 50%;
        background: #2ecc71;
        border: 2px solid #13131a;
        z-index: 6;
    }

    .wt-dot-inroom {
        background: var(--accent-color);
    }

    .wt-in-room-badge {
        font-size: 11px;
        font-weight: 700;
        padding: 4px 9px;
        border-radius: 8px;
        background: rgba(46, 204, 113, 0.16);
        border: 1px solid rgba(46, 204, 113, 0.35);
        color: #7ee3a2;
        white-space: nowrap;
    }

    .wt-s-poster {
        width: 44px;
        height: 62px;
        border-radius: 7px;
        object-fit: cover;
        flex-shrink: 0;
        background: rgba(255, 255, 255, 0.06);
    }

    .wt-s-info {
        flex: 1;
        min-width: 0;
        gap: 3px;
    }

    .wt-s-title {
        font-size: 13px;
        font-weight: 700;
        color: #f4f2f8;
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
        background: rgba(255, 255, 255, 0.07);
        color: #f2f0f7;
    }

    .wt-vote-active {
        background: rgba(46, 204, 113, 0.22);
        color: #7ee3a2;
    }

    .wt-add-btn,
    .wt-play-s-btn {
        background: linear-gradient(135deg, var(--accent-color), var(--accent-hover));
        border-color: transparent;
        color: #fff;
    }

    .wt-remove-btn {
        margin-left: auto;
        width: 26px;
        height: 26px;
        border-radius: 7px;
        color: rgba(182, 178, 200, 0.65);
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .wt-remove-btn:hover {
        background: rgba(220, 40, 60, 0.24);
        color: #ff96a3;
    }

    .wt-tunnel-card {
        border-color: rgba(46, 204, 113, 0.28);
        background: rgba(46, 204, 113, 0.04);
    }

    .wt-tunnel-ok {
        color: #7ee3a2;
    }

    .wt-tunnel-err {
        font-size: 11.5px;
        color: #ff9aab;
        line-height: 1.35;
    }

    .wt-tunnel-check {
        align-items: flex-start;
        gap: 10px;
        padding: 11px 13px;
        border-radius: 12px;
        background: rgba(255, 255, 255, 0.032);
        border: 1px solid rgba(255, 255, 255, 0.08);
        cursor: pointer;
    }

    .wt-tunnel-check-title {
        font-size: 13px;
        font-weight: 700;
        color: #f2f0f8;
    }

    .wt-tunnel-check input {
        margin-top: 3px;
        accent-color: var(--accent-color);
    }

    .wt-btn-group {
        gap: 6px;
        align-items: center;
        flex-shrink: 0;
    }

    .wt-field-head {
        justify-content: space-between;
        align-items: center;
        gap: 8px;
    }

    .wt-paste-btn {
        white-space: nowrap;
        flex-shrink: 0;
    }

    .wt-invite-banner {
        justify-content: space-between;
        align-items: center;
        gap: 10px;
        padding: 9px 12px;
        border-radius: 12px;
        background: rgba(var(--accent-rgb), 0.14);
        border: 1px solid rgba(var(--accent-rgb), 0.34);
        font-size: 12.5px;
        color: #f4f2f8;
    }

    .wt-invite-banner-text {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
</style>
