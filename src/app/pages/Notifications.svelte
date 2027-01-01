<script>
    import { onMount, onDestroy, createEventDispatcher } from "svelte";
    import Icon from "../components/elements/Icon.svelte";
    import CloseIcon from "../icons/close.svg";
    import DeleteIcon from "../icons/delete.svg";
    import { fade } from "svelte/transition";
    import { notificationCount } from "../components/stores/notificationCount";

    let notificationsContainer = null;
    let showed = false;
    const dispatchEvent = createEventDispatcher();
    let notifications = anixApi.notification.all(0);

    function handleClickOutside(e) {
        if (!showed) return (showed = true);

        if (
            showed &&
            notificationsContainer &&
            !notificationsContainer.contains(e.target)
        ) {
            dispatchEvent("closeModal");
        }
    }

    function getNotificationImage(notification) {
        switch (notification.type) {
            case "myCollection":
                return notification.collection_comment.profile.avatar;
            case "relatedRelease":
                return notification.release?.image ?? "./assets/images/no_image.jpg";
            case "friend":
                return notification.by_profile.avatar;
        }
    }

    function notificationClick(e, notification) {
        switch (notification.type) {
            case "myCollection":
                updateViewportComponent(12, {
                    id: notification.collection_comment.collection.id,
                });
                break;
            case "relatedRelease":
                updateViewportComponent(8, {
                    id: notification.release?.id ?? notification.release,
                });
                break;
            case "friend":
                updateViewportComponent(9, notification.by_profile.id);
                break;
        }

        dispatchEvent("closeModal");
    }

    let handledFriendIds = {};

    async function handleFriendAction(e, notification, accept) {
        e.stopPropagation();
        const uid = notification?.by_profile?.id;
        if (!uid || handledFriendIds[uid]) return;
        handledFriendIds = { ...handledFriendIds, [uid]: "busy" };
        try {
            const res = accept
                ? await anixApi.profileFriends.send(uid)
                : await anixApi.profileFriends.hide(uid);
            if (res?.code === 0 || res?.code === 2 || res?.code === 3) {
                handledFriendIds = { ...handledFriendIds, [uid]: accept ? "accepted" : "declined" };
                anixApi.notification.count().then((x) => {
                    if (x?.code === 0) notificationCount.set(x.count);
                }).catch(() => {});
            } else {
                const next = { ...handledFriendIds };
                delete next[uid];
                handledFriendIds = next;
            }
        } catch {
            const next = { ...handledFriendIds };
            delete next[uid];
            handledFriendIds = next;
        }
    }

    onMount(() => {
        document.addEventListener("click", handleClickOutside);
    });

    onDestroy(() => {
        document.removeEventListener("click", handleClickOutside);
    });
</script>

<div
    class="container notifications-modal flex-column"
    bind:this={notificationsContainer}
    in:fade={{ duration: 100 }}
    out:fade={{ duration: 100 }}
>
    <div class="notifications-modal-titlebar">
        <span class="notifications-title">Уведомления</span>
        <div class="modal-buttons flex-row">
            <button
                onclick={async () => {
                    const result = await anixApi.notification.deleteAll().catch(() => null);
                    if (result?.code !== 0) return;
                    notifications = anixApi.notification.all(0);
                    notificationCount.set(0);
                }}
            >
                <Icon
                    src={DeleteIcon}
                    size={{ width: 15, height: 15 }}
                    varColor="--main-text-color"
                />
            </button>
            <button onclick={() => dispatchEvent("closeModal")}>
                <Icon
                    src={CloseIcon}
                    size={{ width: 15, height: 15 }}
                    varColor="--main-text-color"
                />
            </button>
        </div>
    </div>
    {#await notifications then n}
        {#if !n.content?.length}
            <div class="notify-center">
                <span class="third-text">Нет уведомлений</span>
            </div>
        {:else}
            {#each n.content
                .filter((x) => utils.avaliableNotifications.includes(x.type))
                .sort((a, b) => b.timestamp - a.timestamp) as notification}
                <button
                    class="notification flex-row"
                    onclick={(e) => notificationClick(e, notification)}
                >
                    <img
                        src={getNotificationImage(notification)}
                        alt="cover"
                        class="notification-icon"
                    />
                    <div class="flex-column notification-content">
                        <span class="notification-text">
                            {#if notification.type === "myCollection"}
                                Новый комментарий в вашей коллекции
                                <b>"{notification.collection_comment.collection.title}"</b>
                                от пользователя <b>{notification.collection_comment.profile.login}</b>:
                                {notification.collection_comment.message}
                            {:else if notification.type === "relatedRelease"}
                                Появился новый связанный релиз{#if notification.release?.title_ru}
                                    {" "}<b>"{notification.release.title_ru}"</b>
                                {/if}
                            {:else if notification.type === "friend"}
                                Новый запрос в друзья от <b>"{notification.by_profile.login}"</b>
                                {@const fState = handledFriendIds[notification.by_profile.id]}
                                <div class="notif-friend-actions flex-row">
                                    {#if fState === "accepted"}
                                        <span class="notif-friend-tag ok">Принято ✓</span>
                                    {:else if fState === "declined"}
                                        <span class="notif-friend-tag">Отклонено</span>
                                    {:else}
                                        <span
                                            role="button"
                                            tabindex="0"
                                            class="notif-friend-btn accept"
                                            onclick={(e) => handleFriendAction(e, notification, true)}
                                            onkeydown={(e) => { if (e.key === "Enter") handleFriendAction(e, notification, true); }}
                                        >{fState === "busy" ? "..." : "Принять"}</span>
                                        <span
                                            role="button"
                                            tabindex="0"
                                            class="notif-friend-btn decline"
                                            onclick={(e) => handleFriendAction(e, notification, false)}
                                            onkeydown={(e) => { if (e.key === "Enter") handleFriendAction(e, notification, false); }}
                                        >Отклонить</span>
                                    {/if}
                                </div>
                            {/if}
                        </span>
                        <span class="notification-date"
                            >{utils.returnTimeString(
                                notification.timestamp * 1000,
                            )}</span
                        >
                    </div>
                </button>
            {/each}
        {/if}
    {:catch}
        <div class="notify-center">
            <span class="third-text">Не удалось загрузить уведомления</span>
        </div>
    {/await}
</div>

<style>
    .notifications-modal {
        width: 800px;
        max-height: 600px;
        min-height: 400px;
        position: absolute;
        bottom: 10px;
        left: 90px;
        background-color: var(--alt-background-color);
        border-radius: 15px;
        overflow-y: auto;
        overflow-x: hidden;
        gap: 10px;
        padding-bottom: 10px;
        box-shadow: 10px 9px 22px 1px rgba(0, 0, 0, 0.2);
    }

    .notify-center {
        position: absolute;
        left: 50%;
        top: 50%;
        transform: translateX(-50%) translateY(-50%);
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .third-text {
        font-weight: 500;
        font-size: 20px;
    }

    .notification-content {
        width: 100%;
    }

    .notification-date {
        font-size: 12px;
        color: var(--secondary-text-color);
        margin-top: 5px;
        text-align: left;
        width: fit-content;
    }

    .modal-buttons button {
        width: 25px;
        height: 25px;
        border-radius: 100%;
        background-color: var(--alt-gray-background-color);
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .modal-buttons button:hover {
        background-color: var(--select-button-color);
    }

    .modal-buttons {
        gap: 10px;
    }

    .notification {
        margin: 0px 20px;
        padding: 10px;
        gap: 10px;
        background-color: var(--alt-gray-background-color);
        border-radius: 15px;
        z-index: 0;
    }

    .notifications-modal-titlebar {
        padding: 15px 20px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        position: sticky;
        top: 0;
        background-color: var(--alt-background-color);
        z-index: 1;
    }

    .notifications-title {
        font-size: 20px;
        font-weight: bold;
        color: var(--main-text-color);
    }

    .notification-text {
        font-size: 14px;
        color: var(--main-text-color);
        line-height: 20px;
        margin-top: 5px;
        text-align: left;
    }

    .notification-icon {
        width: 50px;
        height: 50px;
        border-radius: 100%;
        object-fit: cover;
    }

    .notif-friend-actions {
        gap: 8px;
        margin-top: 8px;
        align-items: center;
    }

    .notif-friend-btn {
        padding: 4px 12px;
        border-radius: 8px;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
    }

    .notif-friend-btn.accept {
        background: linear-gradient(135deg, var(--accent-color), var(--accent-deep));
        color: #fff;
    }

    .notif-friend-btn.decline {
        background: rgba(255, 255, 255, 0.08);
        border: 1px solid rgba(255, 255, 255, 0.14);
        color: var(--secondary-text-color);
    }

    .notif-friend-tag {
        font-size: 12px;
        font-weight: 700;
        color: var(--secondary-text-color);
    }

    .notif-friend-tag.ok {
        color: #5ee696;
    }
</style>
