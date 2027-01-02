<script>
    import { createEventDispatcher } from "svelte";
    import ProfileAvatar from "../components/profile/ProfileAvatar.svelte";
    import Lottie from "../components/elements/LazyLottie.svelte";
    import AnimeRowItem from "../components/elements/AnimeFullRowCard.svelte";
    import FriendItemRow from "../components/elements/FriendItemRow.svelte";
    import WatchDynamic from "../components/profile/WatchDynamic.svelte";
    import { selectedAvatarFrame } from "../avatarFrames.js";

    export let profileInfo;
    export let blogInfo = null;
    export let friendsInfo = null;
    export let onOpenBookmarks = () => {};
    export let onOpenFriends = () => {};
    export let onOpenVotes = () => {};

    const dispatch = createEventDispatcher();

    let activeTab = "stats";
    let showSocialMenu = false;
    let friendBusy = false;
    let friendMsg = "";
    let toast = "";

    $: profile = profileInfo?.profile ?? {};
    $: isMyProfile = Boolean(profileInfo?.is_my_profile);
    $: coverUrl = blogInfo?.channel?.cover || profile.avatar || "";
    $: friends = Array.isArray(friendsInfo?.content) ? friendsInfo.content : [];

    $: counts = [
        { key: "watching", label: "Смотрю", value: Number(profile.watching_count || 0), color: "var(--watching-color, #4ade80)" },
        { key: "plan", label: "В планах", value: Number(profile.plan_count || 0), color: "var(--plan-color, #c084fc)" },
        { key: "completed", label: "Просмотрено", value: Number(profile.completed_count || 0), color: "var(--completed-color, #818cf8)" },
        { key: "hold_on", label: "Отложено", value: Number(profile.hold_on_count || 0), color: "var(--hold-on-color, #fbbf24)" },
        { key: "dropped", label: "Брошено", value: Number(profile.dropped_count || 0), color: "var(--dropped-color, #f87171)" },
    ];
    $: totalLists = counts.reduce((sum, c) => sum + c.value, 0);

    // Semi-circular arc segments (180° gauge like official Anixart)
    const R = 78;
    const CX = 100;
    const CY = 92;
    const SEMI_LEN = Math.PI * R; // ~245.04
    $: arcSegments = (() => {
        if (totalLists <= 0) return [];
        const nonZero = counts.filter((c) => c.value > 0);
        const gap = nonZero.length > 1 ? 10 : 0;
        const totalGap = gap * Math.max(0, nonZero.length - 1);
        const usable = Math.max(10, SEMI_LEN - totalGap);
        let offset = 0;
        return nonZero.map((c) => {
            const len = Math.max(2, (c.value / totalLists) * usable);
            const seg = { ...c, len, offset };
            offset += len + gap;
            return seg;
        });
    })();

    function releaseWord(n) {
        const mod10 = n % 10;
        const mod100 = n % 100;
        if (mod10 === 1 && mod100 !== 11) return "релиз";
        if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "релиза";
        return "релизов";
    }

    function formatJoinDate(ts) {
        if (!ts) return "";
        try {
            const d = new Date(ts < 1e12 ? ts * 1000 : ts);
            if (Number.isNaN(d.getTime())) return "";
            return d.toLocaleDateString("ru-RU", { day: "numeric", month: "short", year: "numeric" });
        } catch {
            return "";
        }
    }

    function goBack() {
        if (typeof window.__anixMobileBack === "function") {
            window.__anixMobileBack();
        } else {
            window.updateViewportComponent(0, { typeReleases: 0 }, true);
        }
    }

    function flashToast(msg) {
        toast = msg;
        setTimeout(() => {
            if (toast === msg) toast = "";
        }, 1800);
    }

    function copyProfileLink() {
        const url = `https://anixart.app/profile/${profile.id}`;
        navigator.clipboard?.writeText(url).catch(() => {});
        showSocialMenu = false;
        flashToast("Ссылка на профиль скопирована");
    }

    function openExternal(url) {
        showSocialMenu = false;
        window.winApi?.openLink?.(url);
    }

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

    async function handleSendOrAccept() {
        if (friendBusy) return;
        friendBusy = true;
        friendMsg = "";
        try {
            const res = await anixApi.profileFriends.send(profile.id);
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

    async function handleRemoveOrCancel() {
        if (friendBusy) return;
        friendBusy = true;
        friendMsg = "";
        try {
            const res = await anixApi.profileFriends.remove(profile.id);
            if (res?.code === 0 || res?.code === 2 || res?.code === 3) {
                profile.friend_status = res.friend_status ?? null;
                friendMsg = profile.friend_status === 0 ? "Заявка отменена" : "Удалён из друзей";
            } else {
                friendMsg = "Не удалось выполнить";
            }
        } catch {
            friendMsg = "Ошибка сети";
        } finally {
            friendBusy = false;
        }
    }

    function formatPrefList(arr) {
        if (!Array.isArray(arr) || !arr.length) return "";
        return arr
            .slice(0, 3)
            .map((x) => {
                const name = x?.name ?? x?.genre ?? "";
                const pct = x?.percentage ?? x?.percent;
                return pct != null ? `${name} ${Math.round(pct)}%` : name;
            })
            .filter(Boolean)
            .join(", ");
    }

    $: prefGenres = formatPrefList(profile.preferred_genres);
    $: prefAudiences = formatPrefList(profile.preferred_audiences);
    $: prefThemes = formatPrefList(profile.preferred_themes);
    $: hasPrefs = Boolean(prefGenres || prefAudiences || prefThemes);
    $: socials = [
        profile.vk_page?.trim() ? { label: "VK", url: `https://vk.com/${profile.vk_page.trim()}` } : null,
        profile.tg_page?.trim() ? { label: "Telegram", url: `https://t.me/${profile.tg_page.trim()}` } : null,
        profile.tt_page?.trim() ? { label: "TikTok", url: `https://tiktok.com/@${profile.tt_page.trim()}` } : null,
        profile.inst_page?.trim() ? { label: "Instagram", url: `https://instagram.com/${profile.inst_page.trim()}` } : null,
    ].filter(Boolean);
</script>

<div class="mp-page">
    <div class="mp-banner">
        {#if coverUrl}
            <img
                src={coverUrl}
                alt=""
                class="mp-banner-img"
                class:mp-banner-blur={!blogInfo?.channel?.cover}
            />
        {/if}
        <div class="mp-banner-fade"></div>

        <button type="button" class="mp-float-btn mp-float-left" aria-label="Назад" onclick={goBack}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M19 12H5M11 6l-6 6 6 6" />
            </svg>
        </button>

        <button
            type="button"
            class="mp-float-btn mp-float-right"
            aria-label="Поиск"
            onclick={() => window.updateViewportComponent(5, { query: null })}
        >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.6-3.6" />
            </svg>
        </button>
    </div>

    <div class="mp-sheet">
        <div class="mp-avatar-anchor">
            <div class="mp-avatar-ring">
                <ProfileAvatar
                    size={{ width: 82, height: 82 }}
                    src={profile.avatar}
                    alt={profile.login}
                    frame={isMyProfile ? $selectedAvatarFrame : "none"}
                    outlineWidth={0}
                />
                {#if profile.is_online}
                    <span class="mp-online-dot"></span>
                {/if}
            </div>
        </div>

        <div class="mp-identity">
            <div class="mp-name-row">
                <span class="mp-login">{profile.login}</span>
                {#if profile.badge}
                    {#if profile.badge.image_url?.endsWith(".json")}
                        <div class="mp-badge-lottie">
                            <Lottie path={profile.badge.image_url} autoplay={true} />
                        </div>
                    {:else if profile.badge.image_url}
                        <img class="mp-badge-img" src={profile.badge.image_url} alt={profile.badge.name} />
                    {/if}
                {/if}
                {#if profile.is_verified}
                    <img class="mp-badge-img" src="./assets/icons/verified.svg" alt="verified" />
                {/if}
            </div>

            <div class="mp-meta-row">
                <span class="mp-rep" class:mp-rep-bad={(profile.rating_score ?? 0) < 0}>
                    {profile.rating_score ?? 0}
                </span>
                <span class="mp-dot-sep">•</span>
                {#if profile.register_date}
                    <span>на проекте с {formatJoinDate(profile.register_date)}</span>
                {:else if profile.is_online}
                    <span class="mp-online-text">в сети</span>
                {:else if profile.last_activity_time}
                    <span>был(а) {utils.returnTimeString(profile.last_activity_time)}</span>
                {/if}
            </div>

            <div class="mp-status">
                {profile.status?.trim() ? profile.status : "Статус не установлен"}
            </div>

            {#if profile.roles?.length}
                <div class="mp-roles">
                    {#each profile.roles as role}
                        <span class="mp-role" style="--role-c: #{role.color}">{role.name}</span>
                    {/each}
                </div>
            {/if}

            {#if friends.length || profile.friend_count > 0}
                <button type="button" class="mp-friends-strip" onclick={onOpenFriends}>
                    <div class="mp-friend-stack">
                        {#each friends.slice(0, 3) as fr (fr.id)}
                            <img src={fr.avatar} alt={fr.login} class="mp-friend-mini" />
                        {/each}
                    </div>
                    <span>{profile.friend_count ?? friends.length} друзей</span>
                </button>
            {/if}
        </div>

        <div class="mp-actions">
            {#if isMyProfile}
                <button
                    type="button"
                    class="mp-primary-btn"
                    onclick={() => window.updateViewportComponent(7)}
                >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z" />
                    </svg>
                    <span>Редактировать профиль</span>
                </button>
            {:else if profile.friend_status === 2}
                <button type="button" class="mp-primary-btn" disabled={friendBusy} onclick={handleRemoveOrCancel}>
                    {friendBusy ? "..." : "В друзьях (удалить)"}
                </button>
            {:else if profile.friend_status === 0}
                <button type="button" class="mp-primary-btn" disabled={friendBusy} onclick={handleRemoveOrCancel}>
                    {friendBusy ? "..." : "Отменить заявку"}
                </button>
            {:else if profile.friend_status === 1}
                <button type="button" class="mp-primary-btn mp-primary-accent" disabled={friendBusy} onclick={handleSendOrAccept}>
                    {friendBusy ? "..." : "Принять заявку"}
                </button>
            {:else}
                <button type="button" class="mp-primary-btn mp-primary-accent" disabled={friendBusy} onclick={handleSendOrAccept}>
                    {friendBusy ? "..." : "Добавить в друзья"}
                </button>
            {/if}

            <button
                type="button"
                class="mp-more-btn"
                aria-label="Дополнительно"
                onclick={() => (showSocialMenu = !showSocialMenu)}
            >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                    <circle cx="12" cy="5" r="1.8" />
                    <circle cx="12" cy="12" r="1.8" />
                    <circle cx="12" cy="19" r="1.8" />
                </svg>
            </button>
        </div>

        {#if friendMsg}
            <div class="mp-friend-msg">{friendMsg}</div>
        {/if}

        {#if showSocialMenu}
            <div class="mp-menu-card">
                <button type="button" class="mp-menu-row" onclick={copyProfileLink}>
                    Скопировать ссылку на профиль
                </button>
                {#if profile.discord_page?.trim()}
                    <button
                        type="button"
                        class="mp-menu-row"
                        onclick={() => {
                            navigator.clipboard?.writeText(profile.discord_page.trim()).catch(() => {});
                            showSocialMenu = false;
                            flashToast("Discord скопирован");
                        }}
                    >
                        Discord: {profile.discord_page.trim()}
                    </button>
                {/if}
                {#each socials as s}
                    <button type="button" class="mp-menu-row" onclick={() => openExternal(s.url)}>
                        {s.label}
                    </button>
                {/each}
            </div>
        {/if}

        {#if profile.is_banned}
            <div class="mp-ban-card">
                Заблокирован до {utils.returnTimeString(profile.ban_expires * 1000)}.
                {#if profile.ban_reason} Причина: {profile.ban_reason}{/if}
            </div>
        {/if}

        <div class="mp-tabs-row">
            <button
                type="button"
                class="mp-tab"
                class:mp-tab-active={activeTab === "stats"}
                onclick={() => (activeTab = "stats")}
            >
                Статистика
            </button>
            {#if profile.votes?.length}
                <button
                    type="button"
                    class="mp-tab"
                    class:mp-tab-active={activeTab === "votes"}
                    onclick={() => (activeTab = "votes")}
                >
                    Оценки
                </button>
            {/if}
            {#if profile.history?.length && !profile.is_counts_hidden}
                <button
                    type="button"
                    class="mp-tab"
                    class:mp-tab-active={activeTab === "history"}
                    onclick={() => (activeTab = "history")}
                >
                    История
                </button>
            {/if}
            {#if friends.length}
                <button
                    type="button"
                    class="mp-tab"
                    class:mp-tab-active={activeTab === "friends"}
                    onclick={() => (activeTab = "friends")}
                >
                    Друзья
                </button>
            {/if}
        </div>

        {#if activeTab === "stats"}
            {#if profile.is_counts_hidden || profile.is_stats_hidden || profile.is_social_hidden}
                <div class="mp-card mp-privacy">
                    Часть информации скрыта настройками приватности.
                </div>
            {/if}

            {#if !profile.is_stats_hidden}
                <button type="button" class="mp-card mp-gauge-card" onclick={onOpenBookmarks}>
                    <div class="mp-card-head">
                        <span>В списках</span>
                        <span class="mp-info-pill">›</span>
                    </div>

                    <div class="mp-gauge-wrap">
                        <svg viewBox="0 0 200 108" class="mp-gauge-svg">
                            <path
                                d="M {CX - R} {CY} A {R} {R} 0 0 1 {CX + R} {CY}"
                                fill="none"
                                stroke="rgba(255,255,255,0.08)"
                                stroke-width="12"
                                stroke-linecap="round"
                            />
                            {#each arcSegments as seg (seg.key)}
                                <path
                                    d="M {CX - R} {CY} A {R} {R} 0 0 1 {CX + R} {CY}"
                                    fill="none"
                                    stroke={seg.color}
                                    stroke-width="12"
                                    stroke-linecap="round"
                                    stroke-dasharray="{seg.len} 999"
                                    stroke-dashoffset={-seg.offset}
                                />
                            {/each}
                        </svg>
                        <div class="mp-gauge-center">
                            <div class="mp-gauge-num">{totalLists}</div>
                            <div class="mp-gauge-sub">{releaseWord(totalLists)}</div>
                        </div>
                    </div>

                    <div class="mp-legend-grid">
                        {#each counts as c (c.key)}
                            <div class="mp-legend-item">
                                <span class="mp-legend-dot" style:background={c.color}></span>
                                <span class="mp-legend-name">{c.label}</span>
                                <strong class="mp-legend-val">{c.value}</strong>
                            </div>
                        {/each}
                    </div>
                </button>

                <div class="mp-metric-pair">
                    <div class="mp-card mp-metric-card">
                        <div class="mp-metric-val">
                            {Number(profile.watched_episode_count || 0).toLocaleString("ru-RU")}
                        </div>
                        <div class="mp-metric-lbl">серий просмотрено</div>
                    </div>
                    <div class="mp-card mp-metric-card">
                        <div class="mp-metric-val mp-metric-sm">
                            ~ {utils.returnFullStringTime(profile.watched_time || 0)}
                        </div>
                        <div class="mp-metric-lbl">время просмотра</div>
                    </div>
                </div>
            {/if}

            {#if hasPrefs}
                <div class="mp-card mp-prefs-card">
                    {#if prefGenres}
                        <div class="mp-pref-block">
                            <div class="mp-pref-label">Жанры</div>
                            <div class="mp-pref-val">{prefGenres}</div>
                        </div>
                    {/if}
                    {#if prefAudiences}
                        <div class="mp-pref-block">
                            <div class="mp-pref-label">Аудитория</div>
                            <div class="mp-pref-val">{prefAudiences}</div>
                        </div>
                    {/if}
                    {#if prefThemes}
                        <div class="mp-pref-block">
                            <div class="mp-pref-label">Тематика</div>
                            <div class="mp-pref-val">{prefThemes}</div>
                        </div>
                    {/if}
                </div>
            {/if}

            {#if profile.watch_dynamics?.length && !profile.is_counts_hidden}
                <div class="mp-card mp-dynamic-card">
                    <div class="mp-card-head">
                        <span>Динамика просмотра</span>
                    </div>
                    <div class="mp-dynamic-inner">
                        <WatchDynamic src={profile.watch_dynamics} />
                    </div>
                </div>
            {/if}

            {#if profile.history?.length && !profile.is_counts_hidden}
                <div class="mp-section">
                    <div class="mp-section-head">
                        <span>Просмотрено недавно</span>
                    </div>
                    <div class="mp-poster-strip">
                        {#each profile.history.slice(0, 12) as r (r.id)}
                            <button
                                type="button"
                                class="mp-strip-card"
                                onclick={() => window.updateViewportComponent(8, { id: r.id })}
                            >
                                <img src={r.image} alt={r.title_ru} class="mp-strip-poster" loading="lazy" />
                                <div class="mp-strip-title">{r.title_ru}</div>
                                {#if r.last_view_episode?.name}
                                    <div class="mp-strip-sub">{r.last_view_episode.name}</div>
                                {/if}
                            </button>
                        {/each}
                    </div>
                </div>
            {/if}

            {#if profile.votes?.length}
                <div class="mp-section">
                    <div class="mp-section-head">
                        <span>Оценка релизов</span>
                        <button type="button" class="mp-link-btn" onclick={onOpenVotes}>Все</button>
                    </div>
                    <div class="mp-poster-strip">
                        {#each profile.votes.slice(0, 12) as r (r.id)}
                            <button
                                type="button"
                                class="mp-strip-card"
                                onclick={() => window.updateViewportComponent(8, { id: r.id })}
                            >
                                <div class="mp-strip-img-wrap">
                                    <img src={r.image} alt={r.title_ru} class="mp-strip-poster" loading="lazy" />
                                    {#if r.my_vote}
                                        <span class="mp-vote-chip">★ {r.my_vote}</span>
                                    {/if}
                                </div>
                                <div class="mp-strip-title">{r.title_ru}</div>
                            </button>
                        {/each}
                    </div>
                </div>
            {/if}
        {:else if activeTab === "votes"}
            <div class="mp-list-stack">
                {#each profile.votes ?? [] as r (r.id)}
                    <AnimeRowItem anime={r} />
                {/each}
                {#if (profile.votes?.length ?? 0) >= 5}
                    <button type="button" class="mp-load-all-btn" onclick={onOpenVotes}>
                        Показать все оценки
                    </button>
                {/if}
            </div>
        {:else if activeTab === "history"}
            <div class="mp-list-stack">
                {#each profile.history ?? [] as r (r.id)}
                    <AnimeRowItem anime={r} />
                {/each}
            </div>
        {:else if activeTab === "friends"}
            <div class="mp-card mp-friends-card">
                {#each friends as fr (fr.id)}
                    <FriendItemRow profile={fr} />
                {/each}
                {#if (profile.friend_count ?? 0) > 5}
                    <button type="button" class="mp-load-all-btn" onclick={onOpenFriends}>
                        Все друзья ({profile.friend_count})
                    </button>
                {/if}
            </div>
        {/if}
    </div>
</div>

{#if toast}
    <div class="mp-toast">{toast}</div>
{/if}

<style>
    .mp-page {
        width: 100%;
        min-height: 100dvh;
        background: var(--background-color);
        padding-bottom: 14px;
    }

    .mp-banner {
        position: relative;
        width: 100%;
        height: calc(114px + env(safe-area-inset-top, 0px));
        overflow: hidden;
        background: linear-gradient(160deg, rgba(var(--accent-rgb), 0.25), var(--alt-background-color));
    }

    .mp-banner-img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
    }

    .mp-banner-blur {
        filter: blur(18px) saturate(1.2);
        transform: scale(1.18);
        opacity: 0.6;
    }

    .mp-banner-fade {
        position: absolute;
        inset: 0;
        background: linear-gradient(180deg, rgba(0, 0, 0, 0.28) 0%, rgba(14, 15, 20, 0.55) 100%);
    }

    .mp-float-btn {
        position: absolute;
        top: calc(10px + env(safe-area-inset-top, 0px));
        width: 34px;
        height: 34px;
        border-radius: 50%;
        background: rgba(18, 19, 25, 0.62);
        backdrop-filter: blur(10px);
        color: #fff;
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 2;
    }

    .mp-float-left { left: 12px; }
    .mp-float-right { right: 12px; }

    .mp-sheet {
        position: relative;
        z-index: 2;
        margin-top: -22px;
        border-radius: 22px 22px 0 0;
        background: var(--background-color);
        padding: 0 12px 10px;
        box-sizing: border-box;
    }

    .mp-avatar-anchor {
        display: flex;
        justify-content: center;
        margin-top: -41px;
    }

    .mp-avatar-ring {
        position: relative;
        width: 82px;
        height: 82px;
        border-radius: 50%;
        box-shadow: 0 0 0 4px var(--background-color), 0 6px 20px rgba(0, 0, 0, 0.45);
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .mp-online-dot {
        position: absolute;
        right: 3px;
        bottom: 3px;
        width: 13px;
        height: 13px;
        border-radius: 50%;
        background: #4ade80;
        box-shadow: 0 0 0 3px var(--background-color);
    }

    .mp-identity {
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
        margin-top: 9px;
        gap: 4px;
    }

    .mp-name-row {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
    }

    .mp-login {
        font-size: 20px;
        font-weight: 800;
        color: var(--main-text-color);
        letter-spacing: -0.02em;
    }

    .mp-badge-img,
    .mp-badge-lottie {
        width: 20px;
        height: 20px;
        object-fit: contain;
    }

    .mp-meta-row {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        font-size: 12px;
        color: var(--secondary-text-color);
    }

    .mp-rep {
        padding: 1px 6px;
        border-radius: 5px;
        border: 1px solid var(--good-reputation-color, #4ade80);
        color: var(--good-reputation-color, #4ade80);
        font-weight: 700;
        font-size: 11px;
        line-height: 1.3;
    }

    .mp-rep-bad {
        border-color: var(--bad-reputation-color, #f87171);
        color: var(--bad-reputation-color, #f87171);
    }

    .mp-online-text {
        color: #4ade80;
    }

    .mp-status {
        margin-top: 2px;
        font-size: 12.5px;
        color: var(--third-text-color);
        max-width: 90%;
    }

    .mp-roles {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 5px;
        margin-top: 3px;
    }

    .mp-role {
        font-size: 11px;
        padding: 1px 8px;
        border-radius: 999px;
        border: 1px solid var(--role-c);
        color: var(--role-c);
    }

    .mp-friends-strip {
        margin-top: 5px;
        display: inline-flex;
        align-items: center;
        gap: 7px;
        font-size: 12.5px;
        font-weight: 600;
        color: var(--main-text-color);
    }

    .mp-friend-stack {
        display: flex;
        align-items: center;
    }

    .mp-friend-mini {
        width: 22px;
        height: 22px;
        border-radius: 50%;
        object-fit: cover;
        margin-left: -7px;
        border: 2px solid var(--background-color);
    }

    .mp-friend-mini:first-child {
        margin-left: 0;
    }

    .mp-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-top: 12px;
    }

    .mp-primary-btn {
        flex: 1;
        height: 40px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.08);
        color: var(--main-text-color);
        font-size: 13.5px;
        font-weight: 700;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 7px;
    }

    .mp-primary-accent {
        background: linear-gradient(135deg, var(--accent-color), var(--accent-deep));
        color: #fff;
    }

    .mp-more-btn {
        width: 40px;
        height: 40px;
        flex-shrink: 0;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.08);
        color: var(--main-text-color);
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .mp-friend-msg {
        margin-top: 6px;
        text-align: center;
        font-size: 12px;
        color: var(--secondary-text-color);
    }

    .mp-menu-card {
        margin-top: 8px;
        border-radius: 14px;
        background: var(--alt-background-color);
        border: 1px solid rgba(255, 255, 255, 0.08);
        overflow: hidden;
        display: flex;
        flex-direction: column;
    }

    .mp-menu-row {
        padding: 10px 14px;
        text-align: left;
        font-size: 13px;
        color: var(--main-text-color);
        border-bottom: 1px solid rgba(255, 255, 255, 0.05);
    }

    .mp-menu-row:last-child { border-bottom: none; }

    .mp-ban-card {
        margin-top: 10px;
        padding: 9px 12px;
        border-radius: 12px;
        border: 1px solid var(--ban-color, #f87171);
        color: var(--ban-color, #f87171);
        font-size: 12px;
    }

    .mp-tabs-row {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-top: 12px;
        margin-bottom: 10px;
        overflow-x: auto;
        scrollbar-width: none;
    }

    .mp-tabs-row::-webkit-scrollbar { display: none; }

    .mp-tab {
        flex-shrink: 0;
        height: 32px;
        padding: 0 13px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.055);
        color: var(--secondary-text-color);
        font-size: 12.5px;
        font-weight: 600;
        white-space: nowrap;
    }

    .mp-tab-active {
        background: rgba(255, 255, 255, 0.14);
        color: #fff;
    }

    .mp-card {
        width: 100%;
        box-sizing: border-box;
        border-radius: 16px;
        background: rgba(255, 255, 255, 0.04);
        border: 1px solid rgba(255, 255, 255, 0.06);
        padding: 12px 14px;
        margin-bottom: 9px;
        text-align: left;
    }

    .mp-privacy {
        font-size: 12px;
        color: var(--secondary-text-color);
    }

    .mp-card-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 14px;
        font-weight: 700;
        color: var(--main-text-color);
        margin-bottom: 6px;
    }

    .mp-info-pill {
        font-size: 16px;
        color: var(--secondary-text-color);
        line-height: 1;
    }

    .mp-gauge-card {
        display: block;
    }

    .mp-gauge-wrap {
        position: relative;
        width: 100%;
        max-width: 240px;
        margin: 2px auto 8px;
    }

    .mp-gauge-svg {
        width: 100%;
        height: auto;
        display: block;
    }

    .mp-gauge-center {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 6px;
        text-align: center;
        pointer-events: none;
    }

    .mp-gauge-num {
        font-size: 26px;
        font-weight: 800;
        color: var(--main-text-color);
        line-height: 1.05;
    }

    .mp-gauge-sub {
        font-size: 12px;
        color: var(--secondary-text-color);
    }

    .mp-legend-grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 6px 12px;
    }

    .mp-legend-item {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        min-width: 0;
    }

    .mp-legend-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        flex-shrink: 0;
    }

    .mp-legend-name {
        color: var(--secondary-text-color);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .mp-legend-val {
        color: var(--main-text-color);
        font-weight: 700;
    }

    .mp-metric-pair {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
        margin-bottom: 9px;
    }

    .mp-metric-card {
        margin-bottom: 0;
        padding: 11px 12px;
    }

    .mp-metric-val {
        font-size: 17px;
        font-weight: 800;
        color: var(--main-text-color);
        line-height: 1.2;
    }

    .mp-metric-sm {
        font-size: 14.5px;
    }

    .mp-metric-lbl {
        margin-top: 3px;
        font-size: 11.5px;
        color: var(--secondary-text-color);
    }

    .mp-prefs-card {
        display: flex;
        flex-direction: column;
        gap: 8px;
    }

    .mp-pref-label {
        font-size: 11px;
        color: var(--third-text-color);
    }

    .mp-pref-val {
        font-size: 13px;
        font-weight: 600;
        color: var(--main-text-color);
    }

    .mp-dynamic-inner {
        overflow-x: auto;
        scrollbar-width: none;
    }

    .mp-dynamic-inner::-webkit-scrollbar { display: none; }

    .mp-dynamic-inner :global(.watch-dynamic) {
        height: 136px !important;
        max-height: 136px !important;
        margin-top: 6px !important;
        justify-content: space-between !important;
        gap: 2px;
    }

    .mp-dynamic-inner :global(.watch-dynamic-column) {
        margin-right: 0 !important;
        flex: 1;
        min-width: 26px;
    }

    .mp-dynamic-inner :global(.watch-dynamic-column-line) {
        width: 12px !important;
        border-radius: 6px 6px 0 0 !important;
    }

    .mp-dynamic-inner :global(.watch-dynamic-column-count),
    .mp-dynamic-inner :global(.watch-dynamic-column-date) {
        font-size: 9.5px !important;
    }

    .mp-section {
        margin-top: 10px;
    }

    .mp-section-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 14.5px;
        font-weight: 700;
        color: var(--main-text-color);
        margin-bottom: 8px;
        padding: 0 2px;
    }

    .mp-link-btn {
        font-size: 12px;
        font-weight: 600;
        color: var(--accent-color);
    }

    .mp-poster-strip {
        display: flex;
        gap: 8px;
        overflow-x: auto;
        scrollbar-width: none;
        padding-bottom: 4px;
    }

    .mp-poster-strip::-webkit-scrollbar { display: none; }

    .mp-strip-card {
        width: 96px;
        flex-shrink: 0;
        text-align: left;
    }

    .mp-strip-img-wrap {
        position: relative;
    }

    .mp-strip-poster {
        width: 96px;
        height: 136px;
        border-radius: 10px;
        object-fit: cover;
        display: block;
    }

    .mp-vote-chip {
        position: absolute;
        top: 5px;
        right: 5px;
        padding: 1px 5px;
        border-radius: 6px;
        background: rgba(14, 15, 20, 0.85);
        color: #fbbf24;
        font-size: 10.5px;
        font-weight: 700;
    }

    .mp-strip-title {
        margin-top: 4px;
        font-size: 11.5px;
        font-weight: 600;
        color: var(--main-text-color);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        line-height: 1.25;
    }

    .mp-strip-sub {
        font-size: 10.5px;
        color: var(--secondary-text-color);
        margin-top: 1px;
    }

    .mp-list-stack {
        margin: 0 -10px;
    }

    .mp-friends-card {
        display: flex;
        flex-direction: column;
        gap: 6px;
    }

    .mp-load-all-btn {
        width: 100%;
        height: 36px;
        margin-top: 8px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.08);
        color: var(--main-text-color);
        font-size: 12.5px;
        font-weight: 600;
    }

    .mp-toast {
        position: fixed;
        left: 50%;
        transform: translateX(-50%);
        bottom: calc(70px + env(safe-area-inset-bottom, 0px));
        z-index: 90;
        padding: 8px 14px;
        border-radius: 999px;
        background: var(--alt-background-color);
        border: 1px solid rgba(255, 255, 255, 0.12);
        color: var(--main-text-color);
        font-size: 12.5px;
        font-weight: 600;
        box-shadow: 0 8px 20px rgba(0, 0, 0, 0.5);
    }
</style>
