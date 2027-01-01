<script>
    export let profile;
    export let isMyProfile;

    import SocialInfo from "./SocialInfo.svelte";
    import Reputation from "./Reputation.svelte";
    import Lottie from "../elements/LazyLottie.svelte";
    import BaseAltButton from "../buttons/BaseAltButton.svelte";
    import ProfileAvatar from "./ProfileAvatar.svelte";
    import { selectedAvatarFrame } from "../../avatarFrames.js";

    import { createEventDispatcher } from "svelte";
    const dispatch = createEventDispatcher();

    let friendBusy = false;
    let friendMsg = "";

    function friendErrorText(code) {
        switch (code) {
            case 4: return "Пользователь в чёрном списке";
            case 5: return "Вы заблокированы";
            case 6: return "Достигнут лимит друзей";
            case 7: return "У пользователя лимит друзей";
            case 8: return "Приём заявок закрыт";
            case 9: return "Лимит исходящих заявок";
            default: return "Не удалось обновить статус";
        }
    }

    async function handleSendOrAccept(p) {
        if (friendBusy) return;
        friendBusy = true;
        friendMsg = "";
        try {
            const res = await anixApi.profileFriends.send(p.id);
            if (res?.code === 0 || res?.code === 2 || res?.code === 3) {
                profile.friend_status = res.friend_status ?? (res.code === 2 ? 2 : 0);
                if (profile.friend_status === 2) {
                    friendMsg = "Теперь вы друзья!";
                    dispatch("updateProfile");
                } else {
                    friendMsg = "Заявка отправлена";
                }
            } else {
                friendMsg = friendErrorText(res?.code);
            }
        } catch {
            friendMsg = "Ошибка сети";
        } finally {
            friendBusy = false;
        }
    }

    async function handleRemoveOrCancel(p) {
        if (friendBusy) return;
        friendBusy = true;
        friendMsg = "";
        try {
            const res = await anixApi.profileFriends.remove(p.id);
            if (res?.code === 0 || res?.code === 2 || res?.code === 3) {
                profile.friend_status = res.friend_status ?? null;
                friendMsg = p.friend_status === 0 ? "Заявка отменена" : "Удалён из друзей";
            } else {
                friendMsg = "Не удалось выполнить";
            }
        } catch {
            friendMsg = "Ошибка сети";
        } finally {
            friendBusy = false;
        }
    }

    async function handleHideIncoming(p) {
        if (friendBusy) return;
        friendBusy = true;
        friendMsg = "";
        try {
            const res = await anixApi.profileFriends.hide(p.id);
            if (res?.code === 0) {
                profile.friend_status = null;
                friendMsg = "Заявка отклонена";
            } else {
                friendMsg = "Не удалось отклонить";
            }
        } catch {
            friendMsg = "Ошибка сети";
        } finally {
            friendBusy = false;
        }
    }
</script>

<div class="profile-info flex-row">
    <div class="profile-info-image flex-column">
        <div class="p-image">
            <ProfileAvatar
                size={{
                    width: 175,
                    height: 175,
                }}
                src={profile.avatar}
                alt={profile.login}
                frame={isMyProfile ? $selectedAvatarFrame : "none"}
            />
        </div>
        {#if !isMyProfile}
            <div class="profile-info-buttons flex-column">
                {#if profile.friend_status === 2}
                    <BaseAltButton
                        btnType="secondary"
                        text={friendBusy ? "..." : "Удалить из друзей"}
                        onClickCallback={() => handleRemoveOrCancel(profile)}
                    />
                {:else if profile.friend_status === 0}
                    <BaseAltButton
                        btnType="secondary"
                        text={friendBusy ? "..." : "Отменить заявку"}
                        onClickCallback={() => handleRemoveOrCancel(profile)}
                    />
                {:else if profile.friend_status === 1}
                    <BaseAltButton
                        btnType="primary"
                        text={friendBusy ? "..." : "Принять заявку"}
                        onClickCallback={() => handleSendOrAccept(profile)}
                    />
                    <BaseAltButton
                        btnType="secondary"
                        text="Отклонить"
                        onClickCallback={() => handleHideIncoming(profile)}
                    />
                {:else}
                    <BaseAltButton
                        btnType="primary"
                        text={friendBusy ? "..." : "Добавить в друзья"}
                        onClickCallback={() => handleSendOrAccept(profile)}
                    />
                {/if}
                {#if friendMsg}
                    <span class="friend-msg">{friendMsg}</span>
                {/if}
            </div>
        {/if}
    </div>
    <div class="profile-info-main flex-column">
        <div class="profile-info-name flex-row">
            {profile.login}
            {#if profile.badge}
                {#if profile.badge.image_url.endsWith(".json")}
                    <div class="lottie-badge">
                        <Lottie
                            path={profile.badge.image_url}
                            autoplay={true}
                        />
                    </div>
                {:else}
                    <img
                        height="38"
                        width="38"
                        src={profile.badge.image_url}
                        alt={profile.badge.name}
                    />
                {/if}
            {/if}
            {#if profile.is_verified}
                <div class="verified">                    
                    <img height="38" width="38" src="./assets/icons/verified.svg" alt="verified" />
                </div>
            {/if}
            <Reputation score={profile.rating_score} />
            <div
                class="profile-info-online flex-row"
                class:online={profile.is_online}
            >
                {profile.is_online
                    ? "в сети"
                    : `был(а) в сети ${utils.returnTimeString(profile.last_activity_time)}`}
            </div>
        </div>
        {#if profile.status.trim().length > 0}
            <div class="profile-info-status">
                {profile.status}
            </div>
        {/if}
        {#if profile.roles.length > 0}
            <div class="profile-info-roles flex-row">
                {#each profile.roles as role}
                    <div
                        class="profile-info-role flex-row"
                        style="--color: #{role.color}"
                    >
                        <div class="role-dot"></div>
                        <span>{role.name}</span>
                    </div>
                {/each}
            </div>
        {/if}
        <SocialInfo {profile} />
        {#if profile.is_banned}
            <div class="profile-info-banned flex-row">
                <div class="banned-icon">
                    <img src="./assets/icons/deny.svg" alt="banned" />
                </div>
                <div class="banned-text flex-column">
                    <span
                        >Пользователь был заблокирован за нарушение правил до {utils.returnTimeString(
                            profile.ban_expires * 1000,
                        )}</span
                    >
                    <span class="banned-reason"
                        >Причина: {profile.ban_reason}</span
                    >
                </div>
            </div>
        {/if}
    </div>
</div>

<style>
    .verified {
        display: flex;
        align-content: center;
    }

    .profile-info-buttons {
        margin-top: 10px;
        gap: 6px;
        align-items: center;
    }

    .friend-msg {
        font-size: 11.5px;
        color: var(--secondary-text-color);
        text-align: center;
    }

    .banned-text {
        margin: 0;
        color: var(--ban-color);
        font-size: 14px;
    }

    .banned-icon {
        margin-right: 10px;
    }

    .profile-info-banned {
        margin-top: 10px;
        border: 1px solid var(--ban-color);
        border-radius: 10px;
        padding: 10px 20px;
    }

    .profile-info-online {
        float: right;
        margin-left: auto;
        margin-right: 0px;
        font-size: 14px;
        color: var(--secondary-text-color);
    }

    .profile-info-roles {
        margin-top: 10px;
        gap: 7px;
    }

    .profile-info-role {
        justify-items: center;
        align-items: center;
        border-radius: 20px;
        padding: 2px 10px;
        border-color: var(--color);
        border-style: solid;
        border-width: 1px;
        color: var(--color);
        font-size: 12px;
        font-weight: 300;
    }

    .role-dot {
        border-radius: 100%;
        background-color: var(--color);
        width: 8px;
        height: 8px;
        margin-right: 3px;
    }

    .online {
        color: #4aa424;
    }

    .profile-info-main {
        margin-left: 10px;
        margin-top: 95px;
        width: 100%;
    }

    .profile-info-name {
        font-size: 32px;
        font-weight: 600;
        color: var(--main-text-color);
        align-items: center;
        width: 100%;
    }

    .profile-info-name img {
        margin-left: 10px;
    }

    .lottie-badge {
        height: 38px;
        width: 38px;
    }

    .p-image {
        border-radius: 100%;
        outline-color: var(--background-color);
        outline-style: solid;
        outline-width: 6px;
        object-fit: cover;
    }
</style>
