<script>
    import { onMount, onDestroy } from "svelte";
    import { localStorageWritable } from "@babichjacob/svelte-localstorage";
    import Icon from "../components/elements/Icon.svelte";
    import AvatarFrame from "../components/profile/AvatarFrame.svelte";
    import { selectedAvatarFrame } from "../avatarFrames.js";
    import { pageHistory } from "../components/stores/pageHistory.js";
    import { notificationCount } from "../components/stores/notificationCount.js";
    import { watchTogetherStore } from "../components/stores/watchTogetherStore.js";
    import WatchTogetherModal from "../components/watch-together/WatchTogetherModal.svelte";
    import RandomAnimeModal from "../components/discover/RandomAnimeModal.svelte";
    import Notifications from "../pages/Notifications.svelte";

    import HomeIcon from "../icons/home.svg";
    import DiscoverIcon from "../icons/discover.svg";
    import BookmarkIcon from "../icons/bookmark.svg";
    import CollectionIcon from "../icons/collection.svg";
    import TierListIcon from "../icons/tierList.svg";
    import FriendsIcon from "../icons/friends.svg";
    import SearchIcon from "../icons/search.svg";
    import SettingsIcon from "../icons/settings.svg";
    import NotificationIcon from "../icons/notification.svg";
    import NotifiactionAvaliable from "../icons/notificationAvaliable.svg";
    import WatchTogetherIcon from "../icons/watchTogether.svg";

    export let views = [];
    export let viewportComponent = null;
    export let isPlayerActive = false;

    let utoken = null;
    let avatarSrc = "./assets/icons/defaultAvatar.svg";
    let showWtModal = false;
    let showNotifModal = false;
    let showMoreSheet = false;
    let showRandomModal = false;

    const user_token = localStorageWritable("user_token", null);
    const unsubToken = user_token.subscribe((val) => {
        try {
            utoken = JSON.parse(val);
        } catch {
            utoken = null;
        }
        if (utoken?.id && window.anixApi?.profile) {
            window.anixApi.profile
                .get(utoken.id)
                .then((p) => {
                    if (p?.profile?.avatar) avatarSrc = p.profile.avatar;
                })
                .catch(() => {});
        } else {
            avatarSrc = "./assets/icons/defaultAvatar.svg";
        }
    });

    $: history = $pageHistory;
    $: nCount = $notificationCount;
    $: wt = $watchTogetherStore;
    $: isProfilePage = Boolean(views[9] && viewportComponent === views[9]);
    $: isMoreActive = Boolean(
        (views[13] && viewportComponent === views[13]) ||
        (views[2] && viewportComponent === views[2])
    );
    $: if (wt?.pendingInvite && !wt.active) {
        showWtModal = true;
    }

    function goBack() {
        if (showMoreSheet) {
            showMoreSheet = false;
            return true;
        }
        if (showNotifModal) {
            showNotifModal = false;
            return true;
        }
        if (isPlayerActive) {
            window.elecWindow?.exitFullscreen?.();
        }
        if (history.length > 0) {
            let prev;
            pageHistory.update((h) => {
                prev = h.shift();
                return h;
            });
            if (prev?.page) {
                window.updateViewportComponent(prev.page, prev.args, true);
                return true;
            }
        }
        if (isPlayerActive) {
            window.updateViewportComponent(0, { typeReleases: 0 }, true);
            return true;
        }
        return false;
    }

    function nav(idx, args = null) {
        showMoreSheet = false;
        showNotifModal = false;
        window.updateViewportComponent(idx, args);
    }

    onMount(() => {
        window.__anixMobileBack = goBack;
    });

    onDestroy(() => {
        unsubToken?.();
        if (window.__anixMobileBack === goBack) {
            delete window.__anixMobileBack;
        }
    });

    const dockItems = [
        { idx: 0, label: "Главная", icon: HomeIcon, args: { typeReleases: 0 } },
        { idx: 4, label: "Обзор", icon: DiscoverIcon, args: null },
        { idx: 1, label: "Закладки", icon: BookmarkIcon, args: { typeBookmark: 0, sort: 1 } },
        { idx: 3, label: "Коллекции", icon: CollectionIcon, args: null },
    ];
</script>

{#if !isPlayerActive}
    {#if !isProfilePage}
        <header class="m-topbar unselectable">
            <div class="m-top-left">
                {#if history.length > 0}
                    <button type="button" class="m-icon-btn m-back-btn" aria-label="Назад" onclick={goBack}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M15 18l-6-6 6-6" />
                        </svg>
                    </button>
                {/if}
                <button
                    type="button"
                    class="m-brand"
                    aria-label="AnixartMet"
                    onclick={() => nav(0, { typeReleases: 0 })}
                >
                    <img src="./assets/icons/anidesk-transparent.png" alt="AnixartMet" class="m-brand-logo" />
                </button>
            </div>

            <div class="m-top-right">
                <button
                    type="button"
                    class="m-icon-btn"
                    aria-label="Совместный просмотр"
                    onclick={() => { showMoreSheet = false; showWtModal = true; }}
                >
                    <Icon src={WatchTogetherIcon} varColor="--main-text-color" size={{ width: 18, height: 18 }} />
                    {#if wt?.active}
                        <span class="m-live-dot"></span>
                    {/if}
                </button>

                <button
                    type="button"
                    class="m-icon-btn"
                    class:m-icon-active={views[7] && viewportComponent === views[7]}
                    aria-label="Настройки"
                    onclick={() => nav(7)}
                >
                    <Icon src={SettingsIcon} varColor="--main-text-color" size={{ width: 18, height: 18 }} />
                </button>

                <button
                    type="button"
                    class="m-icon-btn"
                    aria-label="Уведомления"
                    onclick={() => { showMoreSheet = false; showNotifModal = !showNotifModal; }}
                >
                    <Icon
                        src={nCount > 0 ? NotifiactionAvaliable : NotificationIcon}
                        varColor="--main-text-color"
                        size={{ width: 18, height: 18 }}
                    />
                    {#if nCount > 0}
                        <span class="m-notif-badge">{nCount > 99 ? "99+" : nCount}</span>
                    {/if}
                </button>

                <button
                    type="button"
                    class="m-avatar-btn"
                    aria-label="Профиль"
                    onclick={() => (utoken ? nav(9, utoken.id) : nav(10))}
                >
                    <div class="m-avatar-wrap">
                        <img src={avatarSrc} alt="Профиль" class="m-avatar-img" />
                        <AvatarFrame frameId={$selectedAvatarFrame} />
                    </div>
                </button>
            </div>
        </header>
    {/if}

    {#if showMoreSheet}
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="m-more-backdrop" onclick={() => (showMoreSheet = false)}>
            <div class="m-more-sheet" onclick={(e) => e.stopPropagation()}>
                <button type="button" class="m-more-item" onclick={() => nav(13)}>
                    <Icon src={TierListIcon} varColor="--main-text-color" size={{ width: 18, height: 18 }} />
                    <span>Тир-лист</span>
                </button>
                <button type="button" class="m-more-item" onclick={() => nav(2)}>
                    <Icon src={FriendsIcon} varColor="--main-text-color" size={{ width: 18, height: 18 }} />
                    <span>Друзья</span>
                </button>
                <button
                    type="button"
                    class="m-more-item"
                    onclick={() => { showMoreSheet = false; showRandomModal = true; }}
                >
                    <span class="m-more-emoji">🎲</span>
                    <span>Случайное аниме</span>
                </button>
                <button
                    type="button"
                    class="m-more-item"
                    onclick={() => { showMoreSheet = false; showWtModal = true; }}
                >
                    <Icon src={WatchTogetherIcon} varColor="--main-text-color" size={{ width: 18, height: 18 }} />
                    <span>Совместный просмотр</span>
                    {#if wt?.active}
                        <span class="m-sheet-live">LIVE</span>
                    {/if}
                </button>
                <button type="button" class="m-more-item" onclick={() => nav(7)}>
                    <Icon src={SettingsIcon} varColor="--main-text-color" size={{ width: 18, height: 18 }} />
                    <span>Настройки</span>
                </button>
            </div>
        </div>
    {/if}

    <nav class="m-bottom-nav unselectable" aria-label="Навигация">
        <div class="m-dock-pill">
            {#each dockItems as item (item.idx)}
                {@const active = Boolean(views[item.idx] && viewportComponent === views[item.idx])}
                <button
                    type="button"
                    class="m-dock-btn"
                    class:m-dock-active={active}
                    aria-label={item.label}
                    onclick={() => nav(item.idx, item.args)}
                >
                    <Icon src={item.icon} varColor="--main-text-color" size={{ width: 18, height: 18 }} />
                    {#if active}
                        <span class="m-dock-label">{item.label}</span>
                    {/if}
                </button>
            {/each}
            <button
                type="button"
                class="m-dock-btn"
                class:m-dock-active={showMoreSheet || isMoreActive}
                aria-label="Ещё"
                onclick={() => (showMoreSheet = !showMoreSheet)}
            >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                    <rect x="4" y="4" width="6.5" height="6.5" rx="1.6" />
                    <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6" />
                    <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6" />
                    <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6" />
                </svg>
                {#if isMoreActive && !showMoreSheet}
                    <span class="m-dock-label">Ещё</span>
                {/if}
            </button>
        </div>

        <button
            type="button"
            class="m-search-fab"
            class:m-search-active={Boolean(views[5] && viewportComponent === views[5])}
            aria-label="Поиск"
            onclick={() => nav(5, { query: null })}
        >
            <Icon src={SearchIcon} varColor="--main-text-color" size={{ width: 19, height: 19 }} />
        </button>
    </nav>
{/if}

{#if showWtModal}
    <WatchTogetherModal showed={showWtModal} on:closeModal={() => (showWtModal = false)} />
{/if}

{#if showRandomModal}
    <RandomAnimeModal showed={showRandomModal} on:closeModal={() => (showRandomModal = false)} />
{/if}

{#if showNotifModal}
    <Notifications showed={showNotifModal} on:closeModal={() => (showNotifModal = false)} />
{/if}

<style>
    .m-topbar {
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        z-index: 50;
        height: calc(46px + env(safe-area-inset-top, 0px));
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: env(safe-area-inset-top, 0px) 14px 0 10px;
        background: color-mix(in srgb, var(--background-color) 90%, transparent);
        backdrop-filter: blur(14px);
        box-sizing: border-box;
    }

    .m-top-left,
    .m-top-right {
        display: flex;
        align-items: center;
        gap: 4px;
    }

    .m-brand {
        display: flex;
        align-items: center;
        padding: 2px;
    }

    .m-brand-logo {
        width: 28px;
        height: 28px;
        border-radius: 8px;
        object-fit: contain;
    }

    .m-icon-btn {
        position: relative;
        width: 34px;
        height: 34px;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        background: transparent;
        color: var(--main-text-color);
        opacity: 0.9;
    }

    .m-icon-btn:active {
        background: rgba(255, 255, 255, 0.08);
    }

    .m-back-btn {
        background: rgba(255, 255, 255, 0.06);
        width: 30px;
        height: 30px;
        margin-right: 2px;
    }

    .m-icon-active {
        opacity: 1;
        background: rgba(var(--accent-rgb), 0.22);
    }

    .m-notif-badge {
        position: absolute;
        top: 2px;
        right: 1px;
        min-width: 15px;
        height: 15px;
        padding: 0 3px;
        border-radius: 999px;
        background: #ef4444;
        color: #fff;
        font-size: 9.5px;
        font-weight: 700;
        line-height: 15px;
        text-align: center;
        box-sizing: border-box;
        box-shadow: 0 0 0 1.5px var(--background-color);
    }

    .m-live-dot {
        position: absolute;
        top: 6px;
        right: 6px;
        width: 6.5px;
        height: 6.5px;
        border-radius: 50%;
        background: #2ecc71;
        box-shadow: 0 0 5px rgba(46, 204, 113, 0.9);
    }

    .m-avatar-btn {
        padding: 0 0 0 5px;
    }

    .m-avatar-wrap {
        position: relative;
        width: 30px;
        height: 30px;
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .m-avatar-img {
        width: 30px;
        height: 30px;
        border-radius: 50%;
        object-fit: cover;
        display: block;
    }

    .m-more-backdrop {
        position: fixed;
        inset: 0;
        z-index: 49;
        background: rgba(0, 0, 0, 0.42);
        display: flex;
        align-items: flex-end;
        justify-content: flex-end;
        padding: 0 12px calc(68px + env(safe-area-inset-bottom, 0px));
        box-sizing: border-box;
    }

    .m-more-sheet {
        width: 224px;
        padding: 6px;
        border-radius: 18px;
        background: color-mix(in srgb, var(--alt-background-color) 96%, transparent);
        backdrop-filter: blur(18px);
        border: 1px solid rgba(255, 255, 255, 0.1);
        box-shadow: 0 14px 36px rgba(0, 0, 0, 0.6);
        display: flex;
        flex-direction: column;
        gap: 2px;
    }

    .m-more-item {
        display: flex;
        align-items: center;
        gap: 11px;
        padding: 10px 12px;
        border-radius: 12px;
        font-size: 13.5px;
        font-weight: 600;
        color: var(--main-text-color);
        text-align: left;
    }

    .m-more-item:active {
        background: rgba(255, 255, 255, 0.08);
    }

    .m-more-emoji {
        width: 18px;
        text-align: center;
        font-size: 15px;
    }

    .m-sheet-live {
        margin-left: auto;
        font-size: 10px;
        font-weight: 800;
        padding: 2px 6px;
        border-radius: 999px;
        background: rgba(46, 204, 113, 0.22);
        color: #4ade80;
    }

    .m-bottom-nav {
        position: fixed;
        left: 12px;
        right: 12px;
        bottom: calc(10px + env(safe-area-inset-bottom, 0px));
        z-index: 50;
        display: flex;
        align-items: center;
        gap: 8px;
        pointer-events: none;
    }

    .m-dock-pill {
        flex: 1;
        min-width: 0;
        height: 48px;
        padding: 4px;
        box-sizing: border-box;
        border-radius: 999px;
        background: color-mix(in srgb, var(--alt-background-color) 92%, transparent);
        backdrop-filter: blur(18px);
        border: 1px solid rgba(255, 255, 255, 0.09);
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 2px;
        pointer-events: auto;
    }

    .m-dock-btn {
        height: 38px;
        min-width: 38px;
        padding: 0 10px;
        border-radius: 999px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        color: var(--secondary-text-color);
        opacity: 0.78;
        flex-shrink: 0;
        transition: background-color 0.16s ease, opacity 0.16s ease;
    }

    .m-dock-active {
        opacity: 1;
        color: #fff;
        background: rgba(var(--accent-rgb), 0.28);
        box-shadow: inset 0 0 0 1px rgba(var(--accent-rgb), 0.36);
        padding: 0 12px;
    }

    .m-dock-label {
        font-size: 12px;
        font-weight: 700;
        white-space: nowrap;
    }

    .m-search-fab {
        width: 48px;
        height: 48px;
        flex-shrink: 0;
        border-radius: 50%;
        background: color-mix(in srgb, var(--alt-background-color) 92%, transparent);
        backdrop-filter: blur(18px);
        border: 1px solid rgba(255, 255, 255, 0.1);
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
        display: flex;
        align-items: center;
        justify-content: center;
        pointer-events: auto;
    }

    .m-search-active {
        background: linear-gradient(135deg, var(--accent-color), var(--accent-deep));
        border-color: transparent;
    }
</style>
