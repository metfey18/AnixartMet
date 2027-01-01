<script>
    import { localStorageWritable } from "@babichjacob/svelte-localstorage";
    import LeftMenuButton from "../left-menu/Button.svelte";
    import LeftMenuAvatar from "../left-menu/Avatar.svelte";
    import Home from "../../pages/Home.svelte";
    import Release from "../../pages/Release.svelte";
    import Profile from "../../pages/Profile.svelte";
    import Login from "../../pages/Login.svelte";
    import Player from "../../pages/Player.svelte";
    import Bookmarks from "../../pages/Bookmarks.svelte";
    import { pageHistory } from "../stores/pageHistory.js";
    import Discover from "../../pages/Discover.svelte";
    import Search from "../../pages/Search.svelte";
    import HomeIcon from "../../icons/home.svg";
    import BookmarkIcon from "../../icons/bookmark.svg";
    import FriendsIcon from "../../icons/friends.svg";
    import DiscoverIcon from "../../icons/discover.svg";
    import SearchIcon from "../../icons/search.svg";
    import NotificationIcon from "../../icons/notification.svg";
    import SettingsIcon from "../../icons/settings.svg";
    import Settings from "../../pages/Settings.svelte";
    import Friends from "../../pages/Friends.svelte";
    import NotAvaliable from "../../pages/NotAvaliable.svelte";
    import CollectionIcon from "../../icons/collection.svg";
    import CollectionList from "../../pages/CollectionList.svelte";
    import Collection from "../../pages/Collection.svelte";
    import Notifications from "../../pages/Notifications.svelte";
    import NotifiactionAvaliable from "../../icons/notificationAvaliable.svg";
    import WatchTogetherIcon from "../../icons/watchTogether.svg";
    import TierListIcon from "../../icons/tierList.svg";
    import TierList from "../../pages/TierList.svelte";
    import WatchTogetherModal from "../watch-together/WatchTogetherModal.svelte";
    import { watchTogetherStore } from "../stores/watchTogetherStore.js";
    import { notificationCount } from "../stores/notificationCount";

    export const views = [
        Home,
        Bookmarks,
        Friends,
        CollectionList,
        Discover,
        Search,
        NotAvaliable,
        Settings,
        Release,
        Profile,
        Login,
        Player,
        Collection,
        TierList
    ];

    export let viewportComponent = null;
    export let argsComponent = null;

    export let viewInfoOld = {
        viewportComponent: null,
        args: null,
    };

    let utoken;

    $: nCount = $notificationCount;
    $: wtActive = $watchTogetherStore.active;
    $: wtPendingInvite = $watchTogetherStore.pendingInvite;

    let deepLinkModalShowed = false;
    $: if (wtPendingInvite && !wtActive) {
        deepLinkModalShowed = true;
    }

    const user_token = localStorageWritable("user_token", null);
    user_token.subscribe((value) => (utoken = JSON.parse(value)));

    window.updateViewportComponent = (page, args, history = false) => {
        setViewportScrollEvent(null);
        viewInfoOld.viewportComponent = viewportComponent;
        viewInfoOld.args = argsComponent;
        if (
            viewInfoOld.viewportComponent == views[page] &&
            (JSON.stringify(viewInfoOld.args) === JSON.stringify(args) ||
                viewInfoOld.args == args)
        )
            return;

        argsComponent = args ?? null;
        viewportComponent = typeof(page) == "number" ? views[page] : page;

        if (viewportComponent != Player && viewportComponent != Release) {
            discordRPC.setActivity({
                name: "AnixartMet",
                type: 3,
                statusDisplayType: 2,
                details: "AnixartMet",
                state: "Ожидание...",
                largeImageKey: "anidesk-transparent",
                largeImageText: "AnixartMet",
                instance: true,
            });
        }

	if (!history && viewInfoOld.viewportComponent !== Player) {
		pageHistory.update(h => {
			if (h[0]?.page !== viewInfoOld.viewportComponent || JSON.stringify(h[0].args) !== JSON.stringify(viewInfoOld.args)) {
				h.unshift({ page: viewInfoOld.viewportComponent, args: viewInfoOld.args });
			}
			return h;
		});
	}
    };

    let myProfile = utoken ? anixApi.profile.get(utoken.id) : null;
</script>

{#snippet defaultAvatar(callback)}
    <LeftMenuAvatar
        onClickCallback={callback}
        avatar="./assets/icons/defaultAvatar.svg"
    />
{/snippet}

<div
    class="left-menu menu-hidden unselectable"
    class:hide={viewportComponent == views[11]}
>
    <div class="top-menu-content">
        {#if !utoken}
            {@render defaultAvatar(() => updateViewportComponent(10))}
        {:else}
            {#await myProfile}
                {@render defaultAvatar(null)}
            {:then p}
                <LeftMenuAvatar
                    onClickCallback={() =>
                        updateViewportComponent(9, utoken.id)}
                    avatar={p.profile?.avatar ?? "./assets/icons/defaultAvatar.svg"}
                />
            {:catch}
                {@render defaultAvatar(() => updateViewportComponent(9, utoken.id))}
            {/await}
        {/if}

        <LeftMenuButton
            icon={HomeIcon}
            selected={viewportComponent == views[0]}
            viewportComponentIndex={0}
            argsComponent = {{
                typeReleases: 0
            }}
        />
        <LeftMenuButton
            icon={BookmarkIcon}
            selected={viewportComponent == views[1]}
            viewportComponentIndex={1}
            argsComponent = {{
                typeBookmark: 0,
                sort: 1
            }}
        />
        <LeftMenuButton
            icon={FriendsIcon}
            selected={viewportComponent == views[2]}
            viewportComponentIndex={2}
        />
        <LeftMenuButton
            icon={CollectionIcon}
            selected={viewportComponent == views[3]}
            viewportComponentIndex={3}
        />
        <LeftMenuButton
            icon={DiscoverIcon}
            selected={viewportComponent == views[4]}
            viewportComponentIndex={4}
        />
        <LeftMenuButton
            icon={SearchIcon}
            selected={viewportComponent == views[5]}
            viewportComponentIndex={5}
            argsComponent={{
                query: null
            }}
        />
        <div class="wt-menu-wrap" title="Тир-лист">
            <LeftMenuButton
                icon={TierListIcon}
                selected={viewportComponent == views[13]}
                viewportComponentIndex={13}
            />
        </div>
    </div>
    <div class="bottom-menu-content">
        <div class="wt-menu-wrap" title="Совместный просмотр">
            <LeftMenuButton
                icon={WatchTogetherIcon}
                modalComponent={WatchTogetherModal}
                type="modal"
            />
            {#if wtActive}
                <span class="wt-live-dot"></span>
            {/if}
        </div>
        <LeftMenuButton
            icon={nCount > 0 ? NotifiactionAvaliable : NotificationIcon}
            modalComponent={Notifications}
            type="modal"
        />
        <LeftMenuButton
            icon={SettingsIcon}
            selected={viewportComponent == views[7]}
            viewportComponentIndex={7}
        />
    </div>
</div>

{#if deepLinkModalShowed}
    <WatchTogetherModal
        showed={deepLinkModalShowed}
        on:closeModal={() => (deepLinkModalShowed = false)}
    />
{/if}

<style>
    .left-menu {
        display: flex;
        flex-direction: column;
        height: 100%;
        background-color: var(--alt-background-color);
        border-right: 1px solid var(--border-subtle, rgba(255, 255, 255, 0.06));
        align-items: center;
        overflow: hidden;
        z-index: 10;
    }

    .top-menu-content {
        width: 100%;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: calc(4px * var(--sidebar-scale, 1));
        margin-top: calc(16px * var(--sidebar-scale, 1));
    }

    .bottom-menu-content {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: calc(4px * var(--sidebar-scale, 1));
        margin-top: auto;
        width: 100%;
        margin-bottom: calc(16px * var(--sidebar-scale, 1));
    }

    .menu-hidden {
        width: calc(72px * var(--sidebar-scale, 1));
        min-width: calc(72px * var(--sidebar-scale, 1));
    }

    .wt-menu-wrap {
        position: relative;
        width: 100%;
        display: flex;
        justify-content: center;
    }

    .wt-live-dot {
        position: absolute;
        top: calc(8px * var(--sidebar-scale, 1));
        right: calc(14px * var(--sidebar-scale, 1));
        width: calc(8px * var(--sidebar-scale, 1));
        height: calc(8px * var(--sidebar-scale, 1));
        border-radius: 50%;
        background: #2ecc71;
        box-shadow: 0 0 8px rgba(46, 204, 113, 0.85);
        pointer-events: none;
    }
</style>
