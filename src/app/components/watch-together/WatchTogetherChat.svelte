<script>
    import { onDestroy } from "svelte";
    import CloseIcon from "../../icons/close.svg";
    import Icon from "../elements/Icon.svelte";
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

    $: wt = $watchTogetherStore;
    $: bufferingText = wt.buffering?.length
        ? `${wt.buffering.map((b) => b.name).join(", ")} буферизует...`
        : "";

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
                    Чат · {wt.participants.length} в комнате
                    {#if wt.mode === "guest" && wt.rttMs !== null}
                        <span class="wt-pc-rtt">{wt.rttMs} мс</span>
                    {/if}
                </span>
                <button class="wt-pc-code" onclick={copyCode}>
                    Код: {wt.roomCode} {copied ? "✓" : ""}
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

        <div class="wt-pc-users flex-row">
            {#each wt.participants as p (p.id)}
                <span class="wt-pc-pill" class:wt-pc-host={p.isHost}>
                    {#if p.avatar}
                        <img src={p.avatar} alt="" class="wt-pc-avatar" />
                    {/if}
                    {p.isHost ? "★ " : ""}{p.name}
                </span>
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
                        <div class="wt-pc-msg flex-column" class:wt-pc-self={msg.senderId === wt.selfId}>
                            <div class="wt-pc-msg-top flex-row">
                                <span class="wt-pc-sender">
                                    {#if msg.senderAvatar}
                                        <img src={msg.senderAvatar} alt="" class="wt-pc-msg-avatar" />
                                    {/if}
                                    {msg.senderName}
                                </span>
                                <span class="wt-pc-time">{formatTime(msg.timestamp)}</span>
                            </div>
                            <span class="wt-pc-text">{msg.text}</span>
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
        width: 320px;
        z-index: 25;
        background: rgba(16, 16, 20, 0.93);
        border: 1px solid rgba(255, 255, 255, 0.12);
        border-radius: 14px;
        padding: 12px;
        box-sizing: border-box;
        gap: 8px;
        color: #fff;
        cursor: default;
        overflow: hidden;
    }

    .wt-pc-header {
        justify-content: space-between;
        align-items: flex-start;
        gap: 8px;
        flex-shrink: 0;
    }

    .wt-pc-title {
        font-size: 13px;
        font-weight: 700;
        display: flex;
        align-items: center;
        gap: 6px;
    }

    .wt-pc-rtt {
        font-size: 10px;
        font-weight: 600;
        color: #7ee36a;
        background: rgba(82, 182, 40, 0.18);
        padding: 1px 5px;
        border-radius: 5px;
    }

    .wt-pc-code {
        font-size: 11px;
        color: rgba(255, 255, 255, 0.7);
        padding: 0;
        text-align: left;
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
        font-weight: 600;
        color: #fff;
        background: rgba(255, 255, 255, 0.12);
        padding: 4px 8px;
        border-radius: 7px;
    }

    .wt-pc-sync:hover {
        background: rgba(255, 255, 255, 0.22);
    }

    .wt-pc-sync-ok {
        background: rgba(82, 182, 40, 0.32) !important;
        color: #9bf77a !important;
    }

    .wt-pc-sync-err {
        background: rgba(210, 40, 40, 0.32) !important;
        color: #ff9c9c !important;
    }

    .wt-pc-close {
        width: 26px;
        height: 26px;
        border-radius: 7px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: rgba(255, 255, 255, 0.1);
    }

    .wt-pc-close:hover {
        background: rgba(255, 255, 255, 0.2);
    }

    .wt-pc-users {
        flex-wrap: wrap;
        gap: 4px;
        flex-shrink: 0;
        max-height: 54px;
        overflow-y: auto;
    }

    .wt-pc-pill {
        font-size: 11px;
        padding: 2px 7px;
        border-radius: 99px;
        background: rgba(255, 255, 255, 0.1);
        color: rgba(255, 255, 255, 0.88);
        display: inline-flex;
        align-items: center;
        gap: 4px;
    }

    .wt-pc-avatar {
        width: 15px;
        height: 15px;
        border-radius: 50%;
        object-fit: cover;
    }

    .wt-pc-msg-avatar {
        width: 14px;
        height: 14px;
        border-radius: 50%;
        object-fit: cover;
    }

    .wt-pc-host {
        background: rgba(204, 46, 86, 0.35);
        color: #ffd1dc;
    }

    .wt-pc-buffering {
        flex-shrink: 0;
        font-size: 11px;
        color: #ffd57a;
        background: rgba(223, 150, 14, 0.2);
        border: 1px solid rgba(223, 150, 14, 0.35);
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
        gap: 6px;
        padding-right: 4px;
        scroll-behavior: auto;
    }

    .wt-pc-messages::-webkit-scrollbar {
        width: 6px;
    }

    .wt-pc-messages::-webkit-scrollbar-track {
        background: rgba(255, 255, 255, 0.05);
        border-radius: 6px;
    }

    .wt-pc-messages::-webkit-scrollbar-thumb {
        background: rgba(255, 255, 255, 0.28);
        border-radius: 6px;
    }

    .wt-pc-messages::-webkit-scrollbar-thumb:hover {
        background: rgba(255, 255, 255, 0.45);
    }

    .wt-pc-scroll-down {
        position: absolute;
        right: 10px;
        bottom: 8px;
        width: 30px;
        height: 30px;
        border-radius: 50%;
        background: var(--slider-button-active-color, #cc2e56);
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
        font-size: 11px;
        color: rgba(255, 255, 255, 0.58);
        text-align: center;
        word-break: break-word;
    }

    .wt-pc-msg {
        flex-shrink: 0;
        background: rgba(255, 255, 255, 0.08);
        border-radius: 9px;
        padding: 6px 9px;
        gap: 2px;
        max-width: 90%;
        align-self: flex-start;
        box-sizing: border-box;
    }

    .wt-pc-self {
        align-self: flex-end;
        background: rgba(204, 46, 86, 0.35);
    }

    .wt-pc-msg-top {
        justify-content: space-between;
        gap: 8px;
        font-size: 10px;
    }

    .wt-pc-sender {
        font-weight: 700;
        color: rgba(255, 255, 255, 0.85);
        display: inline-flex;
        align-items: center;
        gap: 5px;
    }

    .wt-pc-time {
        color: rgba(255, 255, 255, 0.5);
    }

    .wt-pc-text {
        font-size: 12.5px;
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
        height: 34px;
        border-radius: 8px;
        border: 1px solid rgba(255, 255, 255, 0.16);
        background: rgba(0, 0, 0, 0.45);
        color: #fff;
        padding: 0 10px;
        font-size: 12.5px;
    }

    .wt-pc-send {
        width: 34px;
        height: 34px;
        flex-shrink: 0;
        border-radius: 8px;
        background: var(--slider-button-active-color, #cc2e56);
        color: #fff;
        font-size: 14px;
        display: flex;
        align-items: center;
        justify-content: center;
    }
</style>
