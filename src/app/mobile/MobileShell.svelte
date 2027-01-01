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
    $: if (wt?.pendingInvite && !wt.active) {
        showWtModal = true;
    }

    function goBack() {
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
        { idx: 13, label: "Тир-лист", icon: TierListIcon, args: null },
        { idx: 2, label: "Друзья", icon: FriendsIcon, args: null },
    ];
</script>

{#if !isPlayerActive}
    <header class="m-topbar unselectable">
        <div class="m-top-left">
            {#if history.length > 0}
                <button type="button" class="m-icon-btn m-back-btn" aria-label="Назад" onclick={goBack}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M15 18l-6-6 6-6" />
                    </svg>
                </button>
            {/if}
            <button
                type="button"
                class="m-brand"
                onclick={() => window.updateViewportComponent(0, { typeReleases: 0 })}
            >
                <img src="./assets/icons/anidesk-transparent.png" alt="AnixartMet" class="m-brand-logo" />
                <span class="m-brand-name">AnixartMet</span>
            </button>
        </div>

        <div class="m-top-right">
            <button
                type="button"
                class="m-icon-btn"
                aria-label="Совместный просмотр"
                onclick={() => (showWtModal = true)}
            >
                <Icon src={WatchTogetherIcon} varColor="--main-text-color" size={{ width: 20, height: 20 }} />
                {#if wt?.active}
                    <span class="m-live-dot"></span>
                {/if}
            </button>

            <button
                type="button"
                class="m-icon-btn"
                aria-label="Уведомления"
                onclick={() => (showNotifModal = !showNotifModal)}
            >
                <Icon
                    src={nCount > 0 ? NotifiactionAvaliable : NotificationIcon}
                    varColor="--main-text-color"
                    size={{ width: 20, height: 20 }}
                />
            </button>

            <button
                type="button"
                class="m-icon-btn"
                class:m-icon-active={views[7] && viewportComponent === views[7]}
                aria-label="Настройки"
                onclick={() => window.updateViewportComponent(7)}
            >
                <Icon src={SettingsIcon} varColor="--main-text-color" size={{ width: 20, height: 20 }} />
            </button>

            <button
                type="button"
                class="m-avatar-btn"
                aria-label="Профиль"
                onclick={() =>
                    utoken
                        ? window.updateViewportComponent(9, utoken.id)
                        : window.updateViewportComponent(10)}
            >
                <div class="m-avatar-wrap">
                    <img src={avatarSrc} alt="Профиль" class="m-avatar-img" />
                    <AvatarFrame frameId={$selectedAvatarFrame} />
                </div>
            </button>
        </div>
    </header>

    <nav class="m-bottom-nav unselectable" aria-label="Навигация">
        <div class="m-dock-pill">
            {#each dockItems as item (item.idx)}
                {@const active = Boolean(views[item.idx] && viewportComponent === views[item.idx])}
                <button
                    type="button"
                    class="m-dock-btn"
                    class:m-dock-active={active}
                    aria-label={item.label}
                    onclick={() => window.updateViewportComponent(item.idx, item.args)}
                >
                    <Icon src={item.icon} varColor="--main-text-color" size={{ width: 19, height: 19 }} />
                    {#if active}
                        <span class="m-dock-label">{item.label}</span>
                    {/if}
                </button>
            {/each}
        </div>

        <button
            type="button"
            class="m-search-fab"
            class:m-search-active={Boolean(views[5] && viewportComponent === views[5])}
            aria-label="Поиск"
            onclick={() => window.updateViewportComponent(5, { query: null })}
        >
            <Icon src={SearchIcon} varColor="--main-text-color" size={{ width: 21, height: 21 }} />
        </button>
    </nav>
{/if}

{#if showWtModal}
    <WatchTogetherModal showed={showWtModal} on:closeModal={() => (showWtModal = false)} />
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
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: calc(8px + env(safe-area-inset-top, 0px)) 12px 8px;
        background: color-mix(in srgb, var(--background-color) 88%, transparent);
        backdrop-filter: blur(16px);
        border-bottom: 1px solid var(--border-subtle, rgba(255, 255, 255, 0.07));
        box-sizing: border-box;
    }

    .m-top-left,
    .m-top-right {
        display: flex;
        align-items: center;
        gap: 6px;
    }

    .m-brand {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 2px 4px;
    }

    .m-brand-logo {
        width: 28px;
        height: 28px;
        border-radius: 8px;
        object-fit: contain;
    }

    .m-brand-name {
        font-size: 16px;
        font-weight: 800;
        letter-spacing: -0.02em;
        color: var(--main-text-color);
    }

    .m-icon-btn {
        position: relative;
        width: 36px;
        height: 36px;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        background: rgba(255, 255, 255, 0.05);
        color: var(--main-text-color);
    }

    .m-icon-active {
        background: rgba(var(--accent-rgb), 0.22);
        box-shadow: inset 0 0 0 1px rgba(var(--accent-rgb), 0.45);
    }

    .m-live-dot {
        position: absolute;
        top: 6px;
        right: 6px;
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #2ecc71;
        box-shadow: 0 0 6px rgba(46, 204, 113, 0.9);
    }

    .m-avatar-btn {
        padding: 2px;
        margin-left: 2px;
    }

    .m-avatar-wrap {
        position: relative;
        width: 34px;
        height: 34px;
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .m-avatar-img {
        width: 34px;
        height: 34px;
        border-radius: 50%;
        object-fit: cover;
        display: block;
    }

    .m-bottom-nav {
        position: fixed;
        left: 10px;
        right: 10px;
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
        height: 54px;
        padding: 5px 6px;
        box-sizing: border-box;
        border-radius: 999px;
        background: color-mix(in srgb, var(--alt-background-color) 92%, transparent);
        backdrop-filter: blur(18px);
        border: 1px solid rgba(255, 255, 255, 0.1);
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 2px;
        pointer-events: auto;
        overflow-x: auto;
        scrollbar-width: none;
    }

    .m-dock-pill::-webkit-scrollbar {
        display: none;
    }

    .m-dock-btn {
        height: 42px;
        min-width: 40px;
        padding: 0 10px;
        border-radius: 999px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        color: var(--secondary-text-color);
        opacity: 0.78;
        flex-shrink: 0;
        transition: background-color 0.18s ease, opacity 0.18s ease;
    }

    .m-dock-active {
        opacity: 1;
        color: #ffffff;
        background: linear-gradient(135deg, rgba(var(--accent-rgb), 0.34), rgba(var(--accent-deep-rgb), 0.34));
        box-shadow: inset 0 0 0 1px rgba(var(--accent-rgb), 0.48);
        padding: 0 13px;
    }

    .m-dock-label {
        font-size: 12.5px;
        font-weight: 700;
        white-space: nowrap;
    }

    .m-search-fab {
        width: 54px;
        height: 54px;
        flex-shrink: 0;
        border-radius: 50%;
        background: color-mix(in srgb, var(--alt-background-color) 92%, transparent);
        backdrop-filter: blur(18px);
        border: 1px solid rgba(255, 255, 255, 0.11);
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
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
