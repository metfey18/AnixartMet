<script>
    import { onDestroy } from "svelte";
    import CloseIcon from "../../icons/close.svg";
    import Icon from "../elements/Icon.svelte";
    import AvatarFrame from "../profile/AvatarFrame.svelte";
    import { selectedAvatarFrame } from "../../avatarFrames.js";
    import {
        watchTogetherStore,
        sendWatchTogetherChat,
        setWatchTogetherChatOpen,
        requestWatchTogetherSync,
    } from "../stores/watchTogetherStore.js";

    let inputText = "";
    let listNode = null;
    let showScrollDown = false;
    let copied = false;
    let copyTimer = null;
    let syncState = "idle"; // "idle" | "busy" | "done" | "error"
    let syncLabel = "Синхр.";
    let syncTimer = null;

    export let onRequestSync = null;

    $: wt = $watchTogetherStore;
    $: effectiveSelfFrame = $selectedAvatarFrame || "none";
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
        if (p.id === wt.selfId) return p.avatar || window.anixSession?.avatar || "";
        return p.avatar || "";
    }

    function getMessageMeta(msg) {
        const p = (wt.participants || []).find((u) => u.id === msg.senderId);
        const avatar = msg.senderId === wt.selfId
            ? (window.anixSession?.avatar || p?.avatar || msg.senderAvatar || "")
            : (p?.avatar || msg.senderAvatar || "");
        const frame = msg.senderId === wt.selfId
            ? effectiveSelfFrame
            : (p?.frame || msg.senderFrame || "none");
        return { avatar, frame };
    }

    async function handleSyncClick() {
        if (syncState === "busy") return;
        syncState = "busy";
        syncLabel = "...";
        clearTimeout(syncTimer);
        try {
            const res = onRequestSync
                ? await onRequestSync()
                : await requestWatchTogetherSync();
            if (res && res.ok !== false) {
                syncState = "done";
                const t = Number(res.currentTime);
                if (Number.isFinite(t) && res.mode === "host") {
                    const m = Math.floor(Math.max(0, t) / 60);
                    const s = Math.floor(Math.max(0, t) % 60);
                    syncLabel = `✓ ${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
                } else {
                    syncLabel = "✓ Готово";
                }
            } else {
                syncState = "error";
                syncLabel = "Ошибка";
            }
        } catch {
            syncState = "error";
            syncLabel = "Ошибка";
        }
        syncTimer = setTimeout(() => {
            syncState = "idle";
            syncLabel = "Синхр.";
        }, 2200);
    }

    function isNearBottom(el) {
        if (!el) return true;
        return el.scrollHeight - el.scrollTop - el.clientHeight < 90;
    }

    function scrollToBottomNow() {
        if (!listNode) return;
        listNode.scrollTop = listNode.scrollHeight;
        showScrollDown = false;
    }

    function handleListScroll(e) {
        showScrollDown = !isNearBottom(e.currentTarget);
    }

    function autoScroll(node, count) {
        listNode = node;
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
                if (listNode === node) listNode = null;
            },
        };
    }

    function send(e) {
        e?.preventDefault();
        if (!inputText.trim()) return;
        sendWatchTogetherChat(inputText);
        inputText = "";
        requestAnimationFrame(scrollToBottomNow);
    }

    function copyCode() {
        if (!wt.roomCode || !navigator.clipboard) return;
        navigator.clipboard.writeText(wt.roomCode).then(() => {
            copied = true;
            clearTimeout(copyTimer);
            copyTimer = setTimeout(() => (copied = false), 1500);
        }).catch(() => {});
    }

    function formatTime(ts) {
        const d = new Date(ts);
        return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    }

    onDestroy(() => {
        clearTimeout(copyTimer);
        clearTimeout(syncTimer);
    });
</script>

{#if wt.active && wt.chatOpen}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <aside
        class="wt-player-chat flex-column"
        onclick={(e) => e.stopPropagation()}
        onwheel={(e) => e.stopPropagation()}
        onmousemove={(e) => e.stopPropagation()}
        onmousedown={(e) => e.stopPropagation()}
        onmouseup={(e) => e.stopPropagation()}
    >
        <div class="wt-pc-header flex-row">
            <div class="flex-column wt-pc-meta">
                <span class="wt-pc-title">
                    <span class="wt-pc-dot"></span>
                    Комната · {wt.participants.length}
                    {#if wt.mode === "guest" && wt.rttMs !== null}
                        <span class="wt-pc-rtt">{wt.rttMs} мс</span>
                    {/if}
                </span>
                <button class="wt-pc-code" onclick={copyCode}>
                    Код: #{wt.roomCode} {copied ? "✓" : ""}
                </button>
            </div>
            <div class="flex-row wt-pc-actions">
                <button
                    class="wt-pc-sync"
                    class:wt-pc-sync-ok={syncState === "done"}
                    class:wt-pc-sync-err={syncState === "error"}
                    disabled={syncState === "busy"}
                    title={wt.mode === "host"
                        ? "Синхронизировать всех участников по вашему времени"
                        : "Запросить точное время у хоста"}
                    onclick={handleSyncClick}
                >
                    {syncLabel}
                </button>
                <button
                    class="wt-pc-close"
                    aria-label="Закрыть чат"
                    onclick={() => setWatchTogetherChatOpen(false)}
                >
                    <Icon src={CloseIcon} varColor="--main-text-color" size={{ width: 14, height: 14 }} />
                </button>
            </div>
        </div>

        <!-- Participant avatars strip with frames -->
        <div class="wt-pc-users flex-row">
            {#each wt.participants as p (p.id)}
                {@const pAvatar = getParticipantAvatar(p)}
                {@const pFrame = getParticipantFrame(p)}
                <div class="wt-pc-user-chip flex-row" class:wt-pc-host={p.isHost} title={p.name}>
                    <div class="wt-pc-av-wrap wt-pc-av-26">
                        {#if pAvatar}
                            <img src={pAvatar} alt={p.name} class="wt-pc-av-img" />
                        {:else}
                            <span class="wt-pc-av-ph">{(p.name || "?")[0].toUpperCase()}</span>
                        {/if}
                        <AvatarFrame frameId={pFrame} />
                    </div>
                    <span class="wt-pc-uname">{p.isHost ? "★ " : ""}{p.name}</span>
                </div>
            {/each}
        </div>

        {#if bufferingText}
            <div class="wt-pc-buffering">⏳ {bufferingText}</div>
        {/if}

        <div class="wt-pc-messages-wrap">
            <div
                class="wt-pc-messages flex-column"
                use:autoScroll={wt.messages.length}
                onscroll={handleListScroll}
            >
                {#each wt.messages as msg (msg.id)}
                    {#if msg.type === "system"}
                        <div class="wt-pc-system">{msg.text}</div>
                    {:else}
                        {@const meta = getMessageMeta(msg)}
                        {@const isSelf = msg.senderId === wt.selfId}
                        <div class="wt-pc-msg-row flex-row" class:wt-pc-msg-row-self={isSelf}>
                            <div class="wt-pc-av-wrap wt-pc-av-26">
                                {#if meta.avatar}
                                    <img src={meta.avatar} alt={msg.senderName} class="wt-pc-av-img" />
                                {:else}
                                    <span class="wt-pc-av-ph">{(msg.senderName || "?")[0].toUpperCase()}</span>
                                {/if}
                                <AvatarFrame frameId={meta.frame} />
                            </div>
                            <div class="wt-pc-msg flex-column" class:wt-pc-self={isSelf}>
                                <div class="wt-pc-msg-top flex-row">
                                    <span class="wt-pc-sender">{msg.senderName}</span>
                                    <span class="wt-pc-time">{formatTime(msg.timestamp)}</span>
                                </div>
                                <span class="wt-pc-text">{msg.text}</span>
                            </div>
                        </div>
                    {/if}
                {/each}
            </div>
            {#if showScrollDown}
                <button
                    type="button"
                    class="wt-pc-scroll-down"
                    title="Вниз к последним сообщениям"
                    onclick={scrollToBottomNow}
                >
                    ↓
                </button>
            {/if}
        </div>

        <form class="wt-pc-form flex-row" onsubmit={send}>
            <input
                type="text"
                class="wt-pc-input"
                placeholder="Сообщение..."
                maxlength="500"
                bind:value={inputText}
                onkeydown={(e) => {
                    if (e.key === "Escape") {
                        e.stopPropagation();
                        setWatchTogetherChatOpen(false);
                        return;
                    }
                    e.stopPropagation();
                }}
                onkeyup={(e) => e.stopPropagation()}
            />
            <button type="submit" class="wt-pc-send">➤</button>
        </form>
    </aside>
{/if}

<style>
    .wt-player-chat {
        position: absolute;
        top: 16px;
        right: 16px;
        bottom: 132px;
        width: 336px;
        z-index: 25;
        background: linear-gradient(180deg, rgba(18, 17, 25, 0.9), rgba(11, 11, 16, 0.92));
        backdrop-filter: blur(18px);
        border: 1px solid rgba(255, 255, 255, 0.12);
        border-radius: 16px;
        padding: 13px;
        box-sizing: border-box;
        gap: 9px;
        color: #f4f2f8;
        cursor: default;
        overflow: hidden;
        box-shadow: 0 18px 46px rgba(0, 0, 0, 0.55);
    }

    .wt-pc-header {
        justify-content: space-between;
        align-items: flex-start;
        gap: 8px;
        flex-shrink: 0;
    }

    .wt-pc-title {
        font-size: 13px;
        font-weight: 800;
        display: flex;
        align-items: center;
        gap: 6px;
    }

    .wt-pc-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #2ecc71;
        box-shadow: 0 0 8px rgba(46, 204, 113, 0.85);
    }

    .wt-pc-rtt {
        font-size: 10px;
        font-weight: 700;
        color: #7ee3a2;
        background: rgba(46, 204, 113, 0.16);
        padding: 1px 6px;
        border-radius: 6px;
    }

    .wt-pc-code {
        font-size: 11px;
        color: rgba(214, 210, 228, 0.72);
        padding: 0;
        text-align: left;
        letter-spacing: 0.04em;
    }

    .wt-pc-code:hover {
        color: #fff;
    }

    .wt-pc-actions {
        gap: 6px;
        align-items: center;
    }

    .wt-pc-sync {
        font-size: 11px;
        font-weight: 700;
        color: #fff;
        background: rgba(255, 255, 255, 0.1);
        border: 1px solid rgba(255, 255, 255, 0.1);
        padding: 4px 9px;
        border-radius: 8px;
    }

    .wt-pc-sync:hover {
        background: rgba(255, 255, 255, 0.18);
    }

    .wt-pc-sync-ok {
        background: rgba(46, 204, 113, 0.26) !important;
        border-color: rgba(46, 204, 113, 0.4) !important;
        color: #8cf0b2 !important;
    }

    .wt-pc-sync-err {
        background: rgba(220, 40, 60, 0.26) !important;
        color: #ff9aab !important;
    }

    .wt-pc-close {
        width: 26px;
        height: 26px;
        border-radius: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: rgba(255, 255, 255, 0.08);
    }

    .wt-pc-close:hover {
        background: rgba(var(--accent-rgb), 0.28);
    }

    .wt-pc-users {
        flex-wrap: wrap;
        gap: 8px;
        flex-shrink: 0;
        max-height: 82px;
        overflow-y: auto;
        padding: 8px 6px 4px;
        border-top: 1px solid rgba(255, 255, 255, 0.07);
        border-bottom: 1px solid rgba(255, 255, 255, 0.07);
    }

    .wt-pc-user-chip {
        align-items: center;
        gap: 7px;
        padding: 3px 9px 3px 4px;
        border-radius: 99px;
        background: rgba(255, 255, 255, 0.06);
        border: 1px solid rgba(255, 255, 255, 0.08);
        overflow: visible;
    }

    .wt-pc-host {
        background: rgba(var(--accent-rgb), 0.18);
        border-color: rgba(var(--accent-rgb), 0.35);
    }

    .wt-pc-av-wrap {
        position: relative;
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: visible;
    }

    .wt-pc-av-26 {
        width: 26px;
        height: 26px;
    }

    .wt-pc-av-img,
    .wt-pc-av-ph {
        width: 100%;
        height: 100%;
        border-radius: 50%;
        object-fit: cover;
        display: block;
    }

    .wt-pc-av-ph {
        background: linear-gradient(135deg, rgba(var(--accent-rgb), 0.4), rgba(139, 92, 246, 0.4));
        color: #fff;
        font-size: 11px;
        font-weight: 800;
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .wt-pc-uname {
        font-size: 11.5px;
        font-weight: 600;
        color: #f0eef7;
        max-width: 100px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .wt-pc-buffering {
        flex-shrink: 0;
        font-size: 11px;
        color: #ffd57a;
        background: rgba(245, 158, 11, 0.18);
        border: 1px solid rgba(245, 158, 11, 0.35);
        border-radius: 8px;
        padding: 4px 8px;
    }

    .wt-pc-messages-wrap {
        position: relative;
        flex: 1 1 0;
        min-height: 0;
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }

    .wt-pc-messages {
        flex: 1 1 0;
        min-height: 0;
        overflow-y: auto;
        overflow-x: hidden;
        gap: 9px;
        padding: 8px 6px;
        scroll-behavior: auto;
    }

    .wt-pc-scroll-down {
        position: absolute;
        right: 10px;
        bottom: 8px;
        width: 30px;
        height: 30px;
        border-radius: 50%;
        background: var(--accent-color);
        color: #fff;
        font-weight: 800;
        font-size: 15px;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 3px 10px rgba(0, 0, 0, 0.5);
    }

    .wt-pc-system {
        flex-shrink: 0;
        font-size: 10.5px;
        color: rgba(206, 202, 222, 0.68);
        background: rgba(255, 255, 255, 0.05);
        border-radius: 99px;
        padding: 2px 9px;
        text-align: center;
        align-self: center;
        max-width: 92%;
        word-break: break-word;
    }

    .wt-pc-msg-row {
        flex-shrink: 0;
        align-items: flex-end;
        gap: 8px;
        max-width: 94%;
        align-self: flex-start;
        overflow: visible;
    }

    .wt-pc-msg-row-self {
        flex-direction: row-reverse;
        align-self: flex-end;
    }

    .wt-pc-msg {
        background: rgba(255, 255, 255, 0.08);
        border: 1px solid rgba(255, 255, 255, 0.07);
        border-radius: 11px 11px 11px 4px;
        padding: 6px 9px;
        gap: 2px;
        box-sizing: border-box;
        min-width: 0;
    }

    .wt-pc-self {
        background: rgba(var(--accent-rgb), 0.28);
        border-color: rgba(var(--accent-rgb), 0.36);
        border-radius: 11px 11px 4px 11px;
    }

    .wt-pc-msg-top {
        justify-content: space-between;
        gap: 8px;
        font-size: 10px;
    }

    .wt-pc-sender {
        font-weight: 700;
        color: #fff;
    }

    .wt-pc-time {
        color: rgba(255, 255, 255, 0.5);
    }

    .wt-pc-text {
        font-size: 12.5px;
        line-height: 1.38;
        white-space: pre-wrap;
        word-break: break-word;
    }

    .wt-pc-form {
        gap: 6px;
        flex-shrink: 0;
    }

    .wt-pc-input {
        flex: 1;
        min-width: 0;
        height: 36px;
        border-radius: 10px;
        border: 1px solid rgba(255, 255, 255, 0.14);
        background: rgba(0, 0, 0, 0.45);
        color: #fff;
        padding: 0 11px;
        font-size: 12.5px;
    }

    .wt-pc-send {
        width: 36px;
        height: 36px;
        flex-shrink: 0;
        border-radius: 10px;
        background: linear-gradient(135deg, var(--accent-color), var(--accent-hover));
        color: #fff;
        font-size: 14px;
        display: flex;
        align-items: center;
        justify-content: center;
    }
</style>
