<script>
    import BaseMainButton from "../components/buttons/BaseMainButton.svelte";
    import Separator from "../components/elements/Separator.svelte";
    import BlankElement from "../components/settings/BlankElement.svelte";
    import DropdownElement from "../components/settings/DropdownElement.svelte";
    import InfoElement from "../components/settings/InfoElement.svelte";
    import TextAreaElement from "../components/settings/TextAreaElement.svelte";
    import TextboxElement from "../components/settings/TextboxElement.svelte";
    import TitleElement from "../components/settings/TitleElement.svelte";
    import BaseModal from "../components/modal/BaseModal.svelte";
    import ChangePasswordModal from "../components/settings/ChangePasswordModal.svelte";
    import ChangeEmailModal from "../components/settings/ChangeEmailModal.svelte";
    import AvatarCropModal from "../components/settings/AvatarCropModal.svelte";
    import AvatarFrame from "../components/profile/AvatarFrame.svelte";
    import { AVATAR_FRAMES, selectedAvatarFrame, setAvatarFrame } from "../avatarFrames.js";
    import AuthPlaceholder from "../pages/AuthPlaceholder.svelte";
    import Preloader from "../components/gui/Preloader.svelte";

    let isSaving = false,
        avatarBusy = false,
        avatarStatus = "",
        avatarPreview = null,
        cropSrc = "",
        cropFileName = "avatar.jpg",
        showChangePasswordModal = false,
        showChangeEmailModal = false;

    function getCurrentApiHost() {
        const raw = localStorage.getItem("endpointUrl");
        if (!raw) return "api-s.anixsekai.com";
        try {
            const parsed = JSON.parse(raw);
            if (typeof parsed === "string" && parsed.trim()) return parsed.trim();
        } catch {}
        return raw.trim().replace(/^"|"$/g, "") || "api-s.anixsekai.com";
    }

    async function handleUploadAvatar() {
        if (avatarBusy || !window.anixSession?.token) return;
        avatarStatus = "";
        try {
            const res = await window.profileTools?.pickAvatarFile();
            if (res?.canceled) return;
            if (!res?.ok || !res.dataUrl) {
                avatarStatus = res?.error || "Не удалось открыть изображение";
                return;
            }
            cropSrc = res.dataUrl;
            cropFileName = res.name || "avatar.jpg";
        } catch (err) {
            avatarStatus = err?.message || "Ошибка при выборе файла";
        }
    }

    async function handleConfirmAvatarCrop(event) {
        const dataUrl = event?.detail?.dataUrl;
        if (!dataUrl || avatarBusy || !window.anixSession?.token) return;
        avatarBusy = true;
        avatarStatus = "";
        try {
            const res = await window.profileTools?.uploadAvatarData(
                getCurrentApiHost(),
                window.anixSession.token,
                { dataUrl, name: cropFileName },
            );
            if (res?.ok) {
                avatarPreview = res.avatarUrl || res.previewDataUrl || dataUrl;
                if (res.avatarUrl && window.anixSession) {
                    window.anixSession.avatar = res.avatarUrl;
                }
                const sidebarImg = document.querySelector(".left-menu .profile-avatar img, .profile-menu-avatar img");
                if (sidebarImg && avatarPreview) {
                    sidebarImg.src = avatarPreview;
                }
                anixApi.profilePreference.my().catch(() => null);
                avatarStatus = "Аватарка обрезана и обновлена в Anixart!";
                cropSrc = "";
            } else {
                avatarStatus = res?.error || "Не удалось обновить аватарку";
            }
        } catch (err) {
            avatarStatus = err?.message || "Ошибка при загрузке";
        } finally {
            avatarBusy = false;
        }
    }

    async function handleDeleteAvatar() {
        if (avatarBusy || !window.anixSession?.token) return;
        avatarBusy = true;
        avatarStatus = "";
        try {
            const res = await window.profileTools?.deleteAvatar(
                getCurrentApiHost(),
                window.anixSession.token,
            );
            if (res?.ok) {
                avatarPreview = "./assets/icons/defaultAvatar.svg";
                if (window.anixSession) window.anixSession.avatar = null;
                avatarStatus = "Аватарка удалена";
            } else {
                avatarStatus = res?.error || "Не удалось удалить аватарку";
            }
        } catch (err) {
            avatarStatus = err?.message || "Ошибка при удалении";
        } finally {
            avatarBusy = false;
        }
    }

    let unsavedSettings;
    let canChangeLogin;
    const loadingSettings = profileSettingsReady?.then((settings) => {
        if (settings) {
            unsavedSettings = {
                ...settings.socials,
                status: settings.main.status,
                login: settings.login.login,
            };
            canChangeLogin = settings.login.is_change_avaliable ??
                settings.login.is_change_available;
        }
        return settings;
    });
</script>

<div class="flex-column profile-settings">
    {#await loadingSettings}
        <Preloader />
    {:then loadedSettings}
    {#if loadedSettings}
        <InfoElement
            title="Внимание"
            description="Изменить никнейм можно раз в 30 дней. Если пункт смены недоступен, значит вы уже изменяли его недавно."
            type="warning"
        />
        <TitleElement title="Основное" />
        <BlankElement title="Аватарка">
            <div class="avatar-edit-row flex-row">
                <div class="avatar-edit-preview-wrap">
                    <img
                        class="avatar-edit-preview"
                        src={avatarPreview || profileSettings.main?.avatar || window.anixSession?.avatar || "./assets/images/no_image.jpg"}
                        alt="Аватарка"
                    />
                    <AvatarFrame frameId={$selectedAvatarFrame} />
                </div>
                <div class="avatar-edit-controls flex-column">
                    <div class="avatar-edit-buttons flex-row">
                        <BaseMainButton
                            style="primary"
                            width="auto"
                            borderRadius={6}
                            isLoading={avatarBusy}
                            disabled={avatarBusy}
                            onClickCallback={handleUploadAvatar}
                        >
                            Сменить аватарку
                        </BaseMainButton>
                        <BaseMainButton
                            style="secondary"
                            width="auto"
                            borderRadius={6}
                            disabled={avatarBusy}
                            onClickCallback={handleDeleteAvatar}
                        >
                            Удалить
                        </BaseMainButton>
                    </div>
                    {#if avatarStatus}
                        <span class="avatar-edit-status">{avatarStatus}</span>
                    {/if}
                </div>
            </div>
        </BlankElement>
        <div class="avatar-frames-card flex-column">
            <div class="avatar-frames-header flex-row">
                <span class="avatar-frames-title">Рамка аватарки (как в Discord)</span>
                <span class="avatar-frames-sub">Видна в твоём профиле и боковом меню</span>
            </div>
            <div class="avatar-frames-grid">
                {#each AVATAR_FRAMES as f (f.id)}
                    {@const active = $selectedAvatarFrame === f.id}
                    <button
                        type="button"
                        class="avatar-frame-item flex-column"
                        class:avatar-frame-active={active}
                        onclick={() => setAvatarFrame(f.id)}
                    >
                        <div class="avatar-frame-preview-wrap">
                            <img
                                class="avatar-frame-preview-img"
                                src={avatarPreview || profileSettings.main?.avatar || window.anixSession?.avatar || "./assets/images/no_image.jpg"}
                                alt={f.name}
                            />
                            <AvatarFrame frameId={f.id} />
                        </div>
                        <span class="avatar-frame-name">{f.name}</span>
                    </button>
                {/each}
            </div>
        </div>
        <TextboxElement
            title="Никнейм"
            value={profileSettings.login.login}
            disabled={!canChangeLogin}
            placeholder="username"
            onChangeCallback={(e) => (unsavedSettings.login = e.target.value)}
        >
            <BaseMainButton
                style="primary"
                width="100%"
                borderRadius={6}
                isLoading={isSaving}
                disabled={isSaving || !canChangeLogin}
                onClickCallback={async () => {
                    isSaving = true;
                    const res = await anixApi.profilePreference.changeLogin(
                        unsavedSettings.login,
                    ).catch(() => null);
                    if (res?.code === 0) {
                        profileSettings.login.login = unsavedSettings.login;
                        profileSettings.login.is_change_avaliable = false;
                        canChangeLogin = false;
                    }
                    isSaving = false;
                }}>Изменить никнейм</BaseMainButton
            >
        </TextboxElement>
        <BlankElement title="Email">
            <BaseMainButton
                style="primary"
                width="100%"
                borderRadius={6}
                onClickCallback={() => {
                    showChangeEmailModal = true;
                }}>Изменить email</BaseMainButton
            >
        </BlankElement>
        <BlankElement title="Пароль">
            <BaseMainButton
                style="primary"
                width="100%"
                borderRadius={6}
                onClickCallback={() => {
                    showChangePasswordModal = true;
                }}>Изменить пароль</BaseMainButton
            >
        </BlankElement>
        <TextAreaElement
            title="Статус"
            placeholder="Пишите свой статус"
            value={profileSettings.main.status}
            onChangeCallback={(e) => (unsavedSettings.status = e.target.value)}
        >
            <BaseMainButton
                customClasses="profile-settings-button"
                width="100%"
                style="primary"
                borderRadius={6}
                isLoading={isSaving}
                disabled={isSaving}
                onClickCallback={async () => {
                    isSaving = true;
                    const res = await anixApi.profilePreference.statusEdit(
                        unsavedSettings.status,
                    ).catch(() => null);

                    if (res?.code === 0)
                        profileSettings.main.status = unsavedSettings.status;

                    isSaving = false;
                }}>Сохранить</BaseMainButton
            >
        </TextAreaElement>

        <Separator width="75%" />

        <TitleElement title="Социальные сети" />

        <TextboxElement
            title="ВКонтакте"
            value={profileSettings.socials.vk_page}
            onChangeCallback={(e) => (unsavedSettings.vk_page = e.target.value)}
            placeholder="https://vk.com/username или username"
        />

        <TextboxElement
            title="Телеграм"
            value={profileSettings.socials.tg_page}
            onChangeCallback={(e) => (unsavedSettings.tg_page = e.target.value)}
            placeholder="https://t.me/username или username"
        />

        <TextboxElement
            title="Инстаграм"
            value={profileSettings.socials.inst_page}
            onChangeCallback={(e) =>
                (unsavedSettings.inst_page = e.target.value)}
            placeholder="https://instagram.com/username или username"
        />

        <TextboxElement
            title="Тикток"
            value={profileSettings.socials.tt_page}
            onChangeCallback={(e) => (unsavedSettings.tt_page = e.target.value)}
            placeholder="https://tiktok.com/username или username"
        />

        <TextboxElement
            title="Дискорд"
            value={profileSettings.socials.discord_page}
            onChangeCallback={(e) =>
                (unsavedSettings.discord_page = e.target.value)}
            placeholder="username"
        />

        <BlankElement>
            <BaseMainButton
                style="primary"
                width="100%"
                borderRadius={6}
                isLoading={isSaving}
                onClickCallback={async () => {
                    isSaving = true;
                    const res = await anixApi.profilePreference.socialPagesEdit({
                        vkPage: unsavedSettings.vk_page ?? "",
                        tgPage: unsavedSettings.tg_page ?? "",
                        discordPage: unsavedSettings.discord_page ?? "",
                        instPage: unsavedSettings.inst_page ?? "",
                        ttPage: unsavedSettings.tt_page ?? "",
                    }).catch(() => null);

                    if (res?.code === 0) {
                        profileSettings.socials = {
                            vk_page: unsavedSettings.vk_page,
                            tg_page: unsavedSettings.tg_page,
                            discord_page: unsavedSettings.discord_page,
                            inst_page: unsavedSettings.inst_page,
                            tt_page: unsavedSettings.tt_page,
                        };
                    }

                    isSaving = false;
                }}>Сохранить</BaseMainButton
            >
        </BlankElement>

        <Separator width="75%" />

        <TitleElement title="Приватность" />

        <DropdownElement
            title="Кто видит мою статистику, оценки и историю просмотра"
            value={profileSettings.main.privacy_stats}
            values={utils.privacyOptions}
            onChangeCallback={async (e, v) => {
                const res = await anixApi.profilePreference.privacyStatsEdit(v);

                if (res.code == 0) {
                    profileSettings.main.privacy_stats = v;
                }
            }}
        />

        <DropdownElement
            title="Кто видит в профиле мои комментарии, коллекции, видео и друзей"
            value={profileSettings.main.privacy_counts}
            values={utils.privacyOptions}
            onChangeCallback={async (e, v) => {
                const res = await anixApi.profilePreference.privacyCountsEdit(v);

                if (res.code == 0) {
                    profileSettings.main.privacy_counts = v;
                }
            }}
        />

        <DropdownElement
            title="Кто видит мои социальные сети"
            value={profileSettings.main.privacy_social}
            values={utils.privacyOptions}
            onChangeCallback={async (e, v) => {
                const res = await anixApi.profilePreference.privacySocialEdit(v);

                if (res.code == 0) {
                    profileSettings.main.privacy_social = v;
                }
            }}
        />

        <DropdownElement
            title="Кто может отправлять мне заявки в друзья"
            value={profileSettings.main.privacy_friend_requests}
            values={utils.privacyFriendsOptions}
            onChangeCallback={async (e, v) => {
                const res = await anixApi.profilePreference.privacyFriendRequestsEdit(v);

                if (res.code == 0) {
                    profileSettings.main.privacy_friend_requests = v;
                }
            }}
        />

        <BaseModal
            modalComponent={ChangePasswordModal}
            showed={showChangePasswordModal}
            modalSize={{ width: "40%", height: "550px" }}
            on:closeModal={() => {
                showChangePasswordModal = false;
            }}
        />
        <BaseModal
            modalComponent={ChangeEmailModal}
            showed={showChangeEmailModal}
            modalSize={{ width: "40%", height: "550px" }}
            on:closeModal={() => {
                showChangeEmailModal = false;
            }}
        />
    {:else if anixSession}
        <InfoElement title="Ошибка" description="Не удалось загрузить настройки профиля" type="warning" />
    {:else}
        <AuthPlaceholder />
    {/if}
    {/await}
    {#if cropSrc}
        <AvatarCropModal
            src={cropSrc}
            busy={avatarBusy}
            on:cancel={() => (cropSrc = "")}
            on:confirm={handleConfirmAvatarCrop}
        />
    {/if}
</div>

<style>
    .profile-settings {
        align-items: center;
        margin-top: 40px;
    }

    .avatar-edit-row {
        align-items: center;
        gap: 14px;
        width: 100%;
    }

    .avatar-edit-preview-wrap {
        position: relative;
        width: 60px;
        height: 60px;
        flex-shrink: 0;
    }

    .avatar-edit-preview {
        width: 60px;
        height: 60px;
        border-radius: 50%;
        object-fit: cover;
        display: block;
        border: 2px solid rgba(255, 255, 255, 0.14);
        background: rgba(255, 255, 255, 0.06);
    }

    .avatar-frames-card {
        width: 85%;
        max-width: 760px;
        margin: 10px 0 18px;
        padding: 16px 18px;
        border-radius: 14px;
        background: rgba(255, 255, 255, 0.035);
        border: 1px solid rgba(255, 255, 255, 0.08);
        gap: 12px;
    }

    .avatar-frames-header {
        justify-content: space-between;
        align-items: baseline;
        flex-wrap: wrap;
        gap: 6px;
    }

    .avatar-frames-title {
        font-size: 14.5px;
        font-weight: 700;
        color: var(--main-text-color);
    }

    .avatar-frames-sub {
        font-size: 12px;
        color: var(--third-text-color);
    }

    .avatar-frames-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
        gap: 10px;
    }

    .avatar-frame-item {
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding: 12px 6px 10px;
        border-radius: 12px;
        background: rgba(255, 255, 255, 0.03);
        border: 1px solid rgba(255, 255, 255, 0.08);
        cursor: pointer;
        transition: transform 0.16s ease, background 0.16s ease, border-color 0.16s ease;
    }

    .avatar-frame-item:hover {
        transform: translateY(-2px);
        background: rgba(255, 255, 255, 0.07);
        border-color: rgba(255, 255, 255, 0.2);
    }

    .avatar-frame-active {
        background: rgba(var(--accent-rgb), 0.14) !important;
        border-color: rgba(var(--accent-rgb), 0.55) !important;
        box-shadow: 0 0 14px rgba(var(--accent-rgb), 0.22);
    }

    .avatar-frame-preview-wrap {
        position: relative;
        width: 52px;
        height: 52px;
    }

    .avatar-frame-preview-img {
        width: 52px;
        height: 52px;
        border-radius: 50%;
        object-fit: cover;
        display: block;
    }

    .avatar-frame-name {
        font-size: 11.5px;
        font-weight: 600;
        color: var(--secondary-text-color);
        text-align: center;
        line-height: 1.2;
    }

    .avatar-frame-active .avatar-frame-name {
        color: #fff;
    }

    .avatar-edit-controls {
        gap: 6px;
        min-width: 0;
    }

    .avatar-edit-buttons {
        gap: 8px;
        flex-wrap: wrap;
    }

    .avatar-edit-status {
        font-size: 12px;
        color: var(--third-text-color);
    }
</style>
