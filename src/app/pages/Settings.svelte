<script>
    import Separator from "../components/elements/Separator.svelte";
    import SettingsAbout from "../settings-pages/SettingsAbout.svelte";
    import SettingsPlayer from "../settings-pages/SettingsPlayer.svelte";
    import SettingsProfile from "../settings-pages/SettingsProfile.svelte";
    import SettingsPlaying from "../settings-pages/SettingsPlaying.svelte";
    import SettingsUpscale from "../settings-pages/SettingsUpscale.svelte";
    import SettingsHotkeys from "../settings-pages/SettingsHotkeys.svelte";
    import SettingsApp from "../settings-pages/SettingsApp.svelte";
    import SettingsImport from "../settings-pages/SettingsImport.svelte";

    const views = [SettingsProfile, SettingsApp, SettingsPlayer, SettingsPlaying, SettingsUpscale, SettingsAbout, SettingsHotkeys, SettingsImport];

    let viewInfo = {
        page: typeof window !== "undefined" && !window.anixSession ? SettingsApp : SettingsProfile,
        args: null
    }

    function setPage(page, args) {
        viewInfo.page = page;
        viewInfo.args = args;
    }
</script>


<div class="settings flex-row">
    <div class="settings-left-menu flex-column">
        <span class="settings-title">Основное</span>
        <button class="settings-category flex-row" class:selected-category={viewInfo.page == views[0]} onclick={() => setPage(views[0], null)}>Настройки пользователя</button>
        <button class="settings-category flex-row" class:selected-category={viewInfo.page == views[1]} onclick={() => setPage(views[1], null)}>Настройки приложения</button>
        <button class="settings-category flex-row" class:selected-category={viewInfo.page == views[7]} onclick={() => setPage(views[7], null)}>Перенос списков</button>
        <Separator width="100%" />
        <span class="settings-title">Воспроизведение</span>
        <button class="settings-category flex-row" class:selected-category={viewInfo.page == views[2]} onclick={() => setPage(views[2], null)}>Настройки плеера</button>
        <button class="settings-category flex-row" class:selected-category={viewInfo.page == views[3]} onclick={() => setPage(views[3], null)}>Настройки воспроизведения</button>
        <button class="settings-category flex-row" class:selected-category={viewInfo.page == views[4]} onclick={() => setPage(views[4], null)}>Улучшение качества</button>
        <button class="settings-category flex-row" class:selected-category={viewInfo.page == views[6]} onclick={() => setPage(views[6], null)}>Горячие клавиши</button>
        <Separator width="100%" />
        <button class="settings-category flex-row" class:selected-category={viewInfo.page == views[5]} onclick={() => setPage(views[5], null)}>О программе</button>
        <Separator width="100%" />
        <button class="settings-category flex-row" disabled={!anixSession} class:disabled={!anixSession} onclick={() => {
            setAnixSession(null);
            location.reload();
        }}>Выйти</button>
        <Separator width="100%" />
        <div class="build-info flex-column">
            <span class="third-text">AnixartMet v{window.versions.anidesk}</span>
            <span class="third-text">NodeJS v{window.versions.node}</span>
            <span class="third-text">Electron v{window.versions.electron}</span>
            <span class="third-text">Chrome v{window.versions.chrome}</span>
        </div>
    </div>
    <div class="settings-page">
        {#key viewInfo}
        <svelte:component this={viewInfo.page} args={viewInfo.args}></svelte:component>
        {/key}
    </div>
</div>

<style>
    .third-text {
        color: var(--third-text-color);
        font-size: 11px;
        font-weight: 400;
        width: 100%;
    }

    .build-info {
        margin-top: 10px;
        padding: 0 12px;
        box-sizing: border-box;
    }

    .settings {
        justify-content: flex-start;
        height: 100%;
        width: 100%;
        overflow: hidden;
    }

    .settings-page {
        flex: 1;
        min-width: 0;
        overflow-y: auto;
        padding-bottom: 20px;
    }

    .selected-category {
        background-color: var(--accent-soft, rgba(var(--accent-rgb), 0.16)) !important;
        box-shadow: inset 0 0 0 1px rgba(var(--accent-rgb), 0.28);
        color: var(--main-text-color) !important;
    }

    .settings-title {
        font-size: 14px;
        font-weight: 500;
        color: var(--secondary-text-color);
        padding: 0 12px;
        width: 100%;
        box-sizing: border-box;
        margin-bottom: 8px;
        margin-top: 4px;
    }

    .settings-left-menu {
        width: 248px;
        min-width: 236px;
        flex-shrink: 0;
        box-sizing: border-box;
        background-color: var(--alt-background-color);
        border-right: 1px solid var(--border-subtle, rgba(255, 255, 255, 0.06));
        align-items: stretch;
        overflow-y: auto;
        padding: 36px 14px 40px;
    }

    .settings-category {
        margin-top: 2px;
        min-height: 34px;
        width: 100%;
        box-sizing: border-box;
        justify-content: flex-start;
        align-items: center;
        text-align: left;
        padding: 6px 12px;
        border-radius: 10px;
        color: var(--secondary-text-color);
        transition: background-color 0.2s ease-in-out;
    }

    .settings-category:hover {
        background-color: var(--select-button-color);
        color: var(--main-text-color);
    }
</style>
