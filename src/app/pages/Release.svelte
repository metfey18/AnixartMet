<script>
    import LeftReleaseBaseButton from "../components/buttons/LeftReleaseBaseButton.svelte";
    import Preloader from "../components/gui/Preloader.svelte";
    import RatingGraph from "../components/release/RatingGraph.svelte";
    import BookmarkTypes from "../components/elements/BookmarkTypes.svelte";
    import CommentItem from "../components/elements/CommentItem.svelte";
    import AgeRate from "../components/release/AgeRate.svelte";
    import Slider from "../components/elements/Slider.svelte";
    import RelatedReleases from "../components/release/RelatedReleases.svelte";
    import AnimePoster from "../components/release/AnimePoster.svelte";
    import MinInfo from "../components/release/MinInfo.svelte";
    import BaseModal from "../components/modal/BaseModal.svelte";
    import SelectEpisodes from "../components/release/SelectEpisode.svelte";
    import ViewAllButton from "../components/buttons/ViewAllButton.svelte";
    import CommentsModal from "../components/release/CommentsModal.svelte";
    import RelatedReleasesModal from "../components/release/RelatedReleasesModal.svelte";
    import MetaInfo from "../components/gui/MetaInfo.svelte";
    import NotFound from "./NotFound.svelte";
    import Icon from "../components/elements/Icon.svelte";
    import FavoriteIcon from "../icons/favorite.svg";
    import PlayIcon from "../icons/play.svg";
    import WatchTogetherIcon from "../icons/watchTogether.svg";
    import {
        watchTogetherStore,
        addWatchTogetherSuggestion,
    } from "../components/stores/watchTogetherStore.js";
    import { getLastPositionForRelease } from "../playbackPositions.js";
    import { resolveRoomMedia } from "../watchTogetherMedia.js";
    import BookmarkStatsInfo from "../components/profile/BookmarkStatsInfo.svelte";
    import AuthPlaceholder from "./AuthPlaceholder.svelte";
    import NotAvaliable from "./NotAvaliable.svelte";
    import { onDestroy } from "svelte";

    export let args;
    const release = anixApi.release.get(args.id, true).then((data) => {
        if (data.code === 2) return data;
        if (data.code !== 0 || !data.release) {
            throw new Error("Anixart release request failed");
        }

        discordRPC.setActivity({
            name: "AnixartMet",
            type: 3,
            statusDisplayType: 2,
            state: "На странице релиза",
            details: data.release.title_ru.slice(0, 127),
            largeImageKey: "anidesk-transparent",
            largeImageText: "AnixartMet",
            instance: true,
            buttons: [
                {
                    label: "Ссылка на релиз",
                    url: `https://anixart.app/release/${data.release.id}`,
                },
            ],
        }).catch(console.error);
        return data;
    });

    let suggestedReleaseId = null;
    let savedProgress = getLastPositionForRelease(args?.id);
    let resumingSaved = false;
    let resumeController = null;
    let hoverStar = 0;
    let ratingBusy = false;
    let userVoteOverride = null; // null = use release.my_vote
    let ratingFeedback = "";
    let ratingFeedbackTimer = null;
    const VOTE_LABELS = ["", "Ужасно", "Плохо", "Нормально", "Хорошо", "Шедевр"];

    function getMyVote(rel) {
        if (userVoteOverride !== null) return userVoteOverride;
        return Number(rel?.my_vote || 0);
    }

    function recalculateGrade(rel) {
        const total =
            (rel.vote_1_count || 0) +
            (rel.vote_2_count || 0) +
            (rel.vote_3_count || 0) +
            (rel.vote_4_count || 0) +
            (rel.vote_5_count || 0);
        rel.vote_count = total;
        if (total > 0) {
            const sum =
                (rel.vote_1_count || 0) * 1 +
                (rel.vote_2_count || 0) * 2 +
                (rel.vote_3_count || 0) * 3 +
                (rel.vote_4_count || 0) * 4 +
                (rel.vote_5_count || 0) * 5;
            rel.grade = sum / total;
        } else {
            rel.grade = 0;
        }
    }

    function showRatingFeedback(text) {
        ratingFeedback = text;
        clearTimeout(ratingFeedbackTimer);
        ratingFeedbackTimer = setTimeout(() => {
            ratingFeedback = "";
        }, 2500);
    }

    async function setReleaseVote(rel, value) {
        if (!anixSession) {
            showAuthModal = true;
            return;
        }
        if (ratingBusy || !rel?.id) return;
        const prevVote = getMyVote(rel);
        const removing = prevVote === value;
        ratingBusy = true;
        try {
            const res = removing
                ? await anixApi.release.deleteVote(rel.id)
                : await anixApi.release.addVote(rel.id, value);
            if (res && res.code === 0) {
                if (prevVote >= 1 && prevVote <= 5) {
                    const oldKey = `vote_${prevVote}_count`;
                    rel[oldKey] = Math.max(0, (rel[oldKey] || 0) - 1);
                }
                if (removing) {
                    rel.my_vote = 0;
                    userVoteOverride = 0;
                    showRatingFeedback("Оценка удалена");
                } else {
                    const newKey = `vote_${value}_count`;
                    rel[newKey] = (rel[newKey] || 0) + 1;
                    rel.my_vote = value;
                    userVoteOverride = value;
                    showRatingFeedback(`Ваша оценка: ${value} ★ (${VOTE_LABELS[value]})`);
                }
                recalculateGrade(rel);
            } else {
                showRatingFeedback("Не удалось сохранить оценку");
            }
        } catch {
            showRatingFeedback("Ошибка при отправке оценки");
        } finally {
            ratingBusy = false;
        }
    }
    $: wt = $watchTogetherStore;

    async function resumeSavedEpisode(rel) {
        if (!savedProgress || resumingSaved) return;
        resumingSaved = true;
        resumeController?.abort();
        const controller = new AbortController();
        resumeController = controller;
        try {
            const resolved = await resolveRoomMedia(
                {
                    releaseId: rel.id,
                    dubberId: savedProgress.dubberId,
                    dubberName: savedProgress.dubberName,
                    sourceId: savedProgress.sourceId,
                    sourceName: savedProgress.sourceName,
                    episodePosition: savedProgress.episodePosition,
                    episodeName: savedProgress.episodeName,
                },
                controller.signal
            );
            if (controller.signal.aborted) return;
            window.updateViewportComponent(11, {
                src: resolved.playback.src,
                currentQuality: resolved.playback.quality,
                avaliableQuality: resolved.playback.qualities,
                release: resolved.release,
                episodes: resolved.episodes,
                currentEpisode: resolved.episode,
                episodeSource: resolved.source,
            });
        } catch {
            // Fall back to episode picker if saved source couldn't load.
            showSelectEpisodeModal = true;
        } finally {
            resumingSaved = false;
        }
    }

    onDestroy(() => {
        resumeController?.abort();
        clearTimeout(ratingFeedbackTimer);
    });

    function suggestCurrentRelease(rel) {
        if (!rel?.id) return;
        addWatchTogetherSuggestion({
            releaseId: rel.id,
            title: rel.title_ru || rel.title_original || `Релиз #${rel.id}`,
            titleOriginal: rel.title_original || "",
            image: rel.image || "",
            episodesTotal: Number.isInteger(rel.episodes_total) ? rel.episodes_total : null,
            episodesReleased: Number.isInteger(rel.episodes_released) ? rel.episodes_released : null,
            year: rel.year ?? "",
        });
        suggestedReleaseId = rel.id;
    }

    let showSelectEpisodeModal,
        showCommentsModal,
        showRelatedReleasesModal = false,
        showAuthModal = false,
        showNotAvaliableModal = false;
    let modalSubTitle = null;

    let isFavorite = false;
    let favoriteCount = 0;

    async function setFavorite(i) {
        const request = i
            ? anixApi.favorite.add(args.id)
            : anixApi.favorite.delete(args.id);
        const result = await request.catch(() => null);
        if (result?.code !== 0 || isFavorite === i) return;

        changeFavorite(i);
        setFavoriteCount(i ? favoriteCount + 1 : favoriteCount - 1);
    }

    function setFavoriteCount(i) {
        favoriteCount = i;
    }

    function changeFavorite(i) {
        isFavorite = i;
    }

    function returnSoonText(release) {
        if (release.aired_on_date != 0) {
            const d = new Date(release.aired_on_date * 1000);
            return `${d.getDate()} ${d.toLocaleDateString("ru-RU", { month: "short" })}. ${d.getFullYear()} год.`;
        }

        if (release.year)
            return `${utils.seasons[release.season] !== null ? `${utils.seasons[release.season]}, ` : ""}${release.year} г.`;

        return "Скоро";
    }

    const releaseNoteTags = new Set([
        "p", "div", "br", "b", "strong", "i", "em", "u", "s", "del", "ul",
        "ol", "li", "blockquote", "pre", "code", "small", "sub", "sup",
    ]);

    function renderReleaseNote(element, html) {
        const template = document.createElement("template");
        template.innerHTML = html;

        // Only recreate text and formatting elements. Attributes and embedded content are discarded.
        function appendFormatting(parent, nodes) {
            for (const node of nodes) {
                if (node.nodeType === Node.TEXT_NODE) {
                    parent.append(node.data);
                } else if (node.nodeType === Node.ELEMENT_NODE &&
                    node.namespaceURI === "http://www.w3.org/1999/xhtml") {
                    const tag = node.localName;
                    if (releaseNoteTags.has(tag)) {
                        const child = document.createElement(tag);
                        appendFormatting(child, node.childNodes);
                        parent.append(child);
                    } else if (tag === "span" || tag === "a") {
                        appendFormatting(parent, node.childNodes);
                    }
                }
            }
        }

        appendFormatting(element, template.content.childNodes);
    }
</script>

{#await release}
    <Preloader />
{:then r}
    {#if r.release == null || r.code == 2}
        <NotFound />
    {:else}
        {setFavoriteCount(r.release.favorites_count)}
        {changeFavorite(r.release.is_favorite)}
        {#key modalSubTitle}
            <MetaInfo
                subTitle={modalSubTitle === null
                    ? r.release.title_ru
                    : `${modalSubTitle} | ${r.release.title_ru}`}
            />
        {/key}
        <div class="release flex-row" tabindex="-1">
            <div
                tabindex="-1"
                class="left-info-release hide-scroll flex-column"
                onmouseenter={() => {
                    document
                        .querySelector(".left-info-release")
                        .classList.remove("hide-scroll");
                }}
                onmouseleave={() => {
                    document
                        .querySelector(".left-info-release")
                        .classList.add("hide-scroll");
                }}
            >
                <AnimePoster
                    size={{ width: 387, height: 567 }}
                    posterInfo={{
                        poster: r.release.image,
                        title: r.release.title_ru,
                    }}
                    shadow={true}
                    borderRadius={20}
                />
                {#if r.release.is_view_blocked}
                    <LeftReleaseBaseButton
                        text="Недоступно"
                        onClickCallback={null}
                        btnType="blocked"
                    />
                {:else if !r.release.episodes_released}
                    <LeftReleaseBaseButton
                        text={returnSoonText(r.release)}
                        onClickCallback={null}
                        btnType="soon"
                    />
                {:else}
                    <LeftReleaseBaseButton
                        text="Воспроизвести"
                        onClickCallback={() => (showSelectEpisodeModal = true)}
                        btnType="play"
                    >
                        <Icon
                            src={PlayIcon}
                            size={{ width: 28, height: 28 }}
                            varColor="--background-color"
                        />
                    </LeftReleaseBaseButton>
                {/if}
                {#if savedProgress && !r.release.is_view_blocked && r.release.episodes_released}
                    <LeftReleaseBaseButton
                        text={resumingSaved
                            ? "Загрузка..."
                            : `Продолжить · ${savedProgress.episodeName || `${savedProgress.episodePosition} эп.`} · ${utils.returnFormatedTime(savedProgress.currentTime)}`}
                        onClickCallback={() => resumeSavedEpisode(r.release)}
                        btnType="default"
                    >
                        <Icon
                            src={PlayIcon}
                            size={{ width: 20, height: 20 }}
                            varColor="--slider-button-active-color"
                        />
                    </LeftReleaseBaseButton>
                {/if}
                {#if wt.active}
                    <LeftReleaseBaseButton
                        text={suggestedReleaseId === r.release.id || wt.suggestions?.some((s) => s.releaseId === r.release.id)
                            ? "Предложено ✓"
                            : "Предложить в комнату"}
                        onClickCallback={() => suggestCurrentRelease(r.release)}
                        btnType="default"
                    >
                        <Icon
                            src={WatchTogetherIcon}
                            size={{ width: 22, height: 22 }}
                            varColor="--main-text-color"
                        />
                    </LeftReleaseBaseButton>
                {/if}
                <LeftReleaseBaseButton
                    bookmarkType={r.release.profile_list_status ?? 0}
                    btnType="bookmark"
                    release={r.release}
                    on:showAuthModal={() => (showAuthModal = true)}
                ></LeftReleaseBaseButton>
                <LeftReleaseBaseButton
                    text={favoriteCount}
                    onClickCallback={() => {
                        if (anixSession) {
                            isFavorite ? setFavorite(false) : setFavorite(true);
                        } else {
                            showAuthModal = true;
                        }
                    }}
                    btnType="favorite"
                    favorite={isFavorite}
                >
                    <Icon
                        src={FavoriteIcon}
                        varColor={isFavorite
                            ? "--hold-on-color"
                            : "--main-text-color"}
                        size={{ width: 22, height: 28 }}
                    />
                </LeftReleaseBaseButton>

                {#if r.release.status?.id !== 3}
                    {@const myVote = getMyVote(r.release)}
                    <div class="rating-container flex-row">
                        <div class="rate-text">
                            <span class="rating-text">Рейтинг</span>
                            <span class="rate"
                                >{r.release.grade.toFixed(2)}</span
                            >
                            <div class="rate-vote-text">
                                <span class="rating-votes"
                                    >{r.release.vote_count}</span
                                > голосов
                            </div>
                        </div>
                        <RatingGraph release={r.release} />
                    </div>
                    <div class="user-rating-box flex-column">
                        <div class="user-rating-row flex-row">
                            <div
                                class="star-picker flex-row"
                                role="radiogroup"
                                aria-label="Оценить релиз"
                                onmouseleave={() => (hoverStar = 0)}
                            >
                                {#each [1, 2, 3, 4, 5] as star}
                                    <button
                                        type="button"
                                        class="star-btn"
                                        class:star-active={star <= (hoverStar || myVote)}
                                        class:star-hover={hoverStar > 0 && star <= hoverStar}
                                        disabled={ratingBusy}
                                        aria-label="Оценка {star} из 5"
                                        title={myVote === star ? "Нажмите, чтобы убрать оценку" : `${star} — ${VOTE_LABELS[star]}`}
                                        onmouseenter={() => (hoverStar = star)}
                                        onclick={() => setReleaseVote(r.release, star)}
                                    >
                                        ★
                                    </button>
                                {/each}
                            </div>
                            {#if myVote > 0}
                                <button
                                    type="button"
                                    class="clear-vote-btn"
                                    disabled={ratingBusy}
                                    title="Убрать оценку"
                                    onclick={() => setReleaseVote(r.release, myVote)}
                                >
                                    ×
                                </button>
                            {/if}
                        </div>
                        <span class="user-rating-hint">
                            {#if ratingFeedback}
                                {ratingFeedback}
                            {:else if hoverStar > 0}
                                {hoverStar} / 5 · {VOTE_LABELS[hoverStar]}
                            {:else if myVote > 0}
                                Ваша оценка: {myVote} / 5 · {VOTE_LABELS[myVote]}
                            {:else}
                                Оценить релиз
                            {/if}
                        </span>
                    </div>
                {/if}
                <div class="bookmarks-bar-container">
                    <BookmarkTypes
                        types={{
                            watching: r.release.watching_count,
                            plan: r.release.plan_count,
                            completed: r.release.completed_count,
                            hold_on: r.release.hold_on_count,
                            dropped: r.release.dropped_count,
                        }}
                    />
                </div>
                <BookmarkStatsInfo item={r.release}  size={13} type="grid"/>
            </div>
            <div tabindex="-1" class="right-info-release flex-column">
                <div class="release-title">{r.release.title_ru}</div>
                <div class="release-alt-title">
                    {r.release.title_original}
                    <AgeRate ageRate={r.release.age_rating} />
                </div>
                {#if r.release.note}
                    <div class="release-note flex-column" use:renderReleaseNote={r.release.note}></div>
                {/if}
                <div class="release-description">{r.release.description}</div>
                <div class="flex-row">
                    {#if r.release.screenshot_images.length > 0}
                        <div class="release-images">
                            Кадры
                            <Slider
                                images={r.release.screenshot_images}
                                params={{
                                    id: "release-images-slider",
                                    widthSlider: 880,
                                    heightSlider: 250,
                                    minHeightSlider: 250,
                                    minWidthSlider: 440,
                                    heightImg: 242,
                                    scrollParam: 440,
                                }}
                            />
                        </div>
                    {:else if r.release.related_releases.length > 0}
                        <RelatedReleases
                            release={r.release}
                            on:viewAllCalled={() =>
                                (showRelatedReleasesModal = true)}
                        />
                    {/if}
                    <MinInfo release={r.release} />
                </div>
                {#if r.release.screenshot_images.length > 0 && r.release.related_releases.length > 0}
                    <RelatedReleases
                        release={r.release}
                        on:viewAllCalled={() =>
                            (showRelatedReleasesModal = true)}
                    />
                {/if}
                <div class="release-comments flex-column">
                    <div class="comments-title flex-row">
                        <div class="flex-column">
                            <span>Комментарии</span>
                            <span class="minText">Популярные и актуальные</span>
                        </div>
                    </div>
                    {#each r.release.comments as comment (comment.id)}
                        <CommentItem
                            {comment}
                            on:showAuthModal={() => (showAuthModal = true)}
                            on:notAvaliable={() =>
                                (showNotAvaliableModal = true)}
                        />
                    {/each}
                    <ViewAllButton
                        marginLeft={"0"}
                        width={"100%"}
                        onClickCallback={() => (showCommentsModal = true)}
                    />
                </div>
            </div>
        </div>
        <BaseModal
            modalComponent={SelectEpisodes}
            showed={showSelectEpisodeModal}
            modalSize={{ width: "1000px", height: "580px" }}
            modalArgs={{ ...r.release, highlightEpisodePosition: savedProgress?.episodePosition ?? null }}
            bind:modalTitle={modalSubTitle}
            on:closeModal={() => (showSelectEpisodeModal = false)}
        />
        <BaseModal
            modalComponent={CommentsModal}
            modalSize={{ width: "75%", height: "80%" }}
            showed={showCommentsModal}
            modalArgs={r.release}
            bind:modalTitle={modalSubTitle}
            on:closeModal={() => (showCommentsModal = false)}
        />
        <BaseModal
            modalComponent={RelatedReleasesModal}
            modalArgs={r.release.related}
            showed={showRelatedReleasesModal}
            bind:modalTitle={modalSubTitle}
            on:closeModal={() => (showRelatedReleasesModal = false)}
        />

        <BaseModal
            modalComponent={AuthPlaceholder}
            showed={showAuthModal}
            bind:modalTitle={modalSubTitle}
            modalSize={{ width: "70%", height: "90%" }}
            on:closeModal={() => (showAuthModal = false)}
        />

        <BaseModal
            modalComponent={NotAvaliable}
            showed={showNotAvaliableModal}
            bind:modalTitle={modalSubTitle}
            modalSize={{ width: "60%", height: "70%" }}
            on:closeModal={() => (showNotAvaliableModal = false)}
        />
    {/if}
{:catch}
    <p role="status">Не удалось загрузить релиз</p>
{/await}

<style>
    :global(.release-minInfo) {
        margin-top: 40px;
        margin-left: auto;
        margin-right: 5px;
    }

    .right-info-release {
        overflow-y: auto;
        overflow-anchor: auto;
        will-change: scroll-position;
        padding-top: 20px;
        padding-bottom: 20px;
        padding-right: 20px;
        width: 100%;
    }

    :global(.related-releases) {
        min-width: 530px;
    }

    .bookmarks-bar-container {
        margin-top: 10px;
        margin-right: 6px;
        min-width: 385px;
    }

    .rating-container {
        margin-top: 20px;
        min-width: 390px;
    }

    .rate-text {
        display: flex;
        flex-direction: column;
        margin-left: 4px;
        min-width: 88px;
    }

    :global(.slider) {
        margin-top: 4px;
    }

    .rating-text {
        font-size: 15px;
        color: var(--main-text-color);
        font-weight: 300;
    }

    .rate {
        font-size: 32px;
        color: var(--main-text-color);
        font-weight: bold;
        letter-spacing: 0.5px;
        line-height: 32px;
        margin-top: 5px;
        margin-bottom: 3px;
    }

    .rate-vote-text {
        font-size: 12px;
        color: var(--secondary-text-color);
    }

    .rating-votes {
        font-weight: bold;
    }

    .release-comments {
        margin-top: 10px;
        font-size: 20px;
        font-weight: bold;
        color: var(--main-text-color);
    }

    .minText {
        font-size: 14px;
        font-weight: normal;
        color: var(--secondary-text-color);
    }

    .release-images {
        font-size: 20px;
        font-weight: bold;
        color: var(--main-text-color);
        margin-bottom: 5px;
        margin-right: 50px;
    }

    .release {
        width: 100%;
        height: 100%;
        overflow: hidden;
    }

    .release-note {
        display: flex;
        font-size: 12px;
        color: var(--main-text-color);
        background-color: var(--alt-background-color);
        width: calc(100% - 30px);
        padding: 10px;
        padding-left: 20px;
        border-radius: 10px;
        margin-top: 5px;
        margin-bottom: 10px;
        line-height: 22px;
    }

    .left-info-release img {
        border-radius: 15px;
        object-fit: cover;
    }

    .left-info-release {
        max-width: 388px;
        overflow-y: auto;
        overflow-x: hidden;
        padding-left: 20px;
        padding-top: 20px;
        padding-bottom: 20px;
        display: flex;
        width: fit-content;
        /* flex-wrap: nowrap; */
        min-width: 390px;
        padding-right: 15px;
    }

    .left-info-release::-webkit-scrollbar {
        width: 6px;
        height: 17px;
    }

    .right-info-release {
        margin-left: 20px;
    }

    .release-title {
        margin-top: 10px;
        font-size: 30px;
        font-weight: bold;
        color: var(--main-text-color);
        margin-bottom: 5px;
    }

    .release-alt-title {
        font-size: 16px;
        font-weight: bold;
        color: var(--secondary-text-color);
        margin-bottom: 5px;
        display: flex;
        flex-direction: row;
        align-items: center;
    }

    .release-description {
        font-size: 14px;
        color: var(--main-text-color);
        line-height: 24px;
        margin-bottom: 15px;
    }

    .left-info-release {
        padding-top: 8px;
    }

    .user-rating-box {
        align-items: center;
        justify-content: center;
        gap: 4px;
        margin-top: 6px;
        margin-bottom: 12px;
        padding: 10px 14px;
        border-radius: 14px;
        background: rgba(255, 255, 255, 0.045);
        border: 1px solid rgba(255, 255, 255, 0.08);
    }

    .user-rating-row {
        align-items: center;
        justify-content: center;
        gap: 8px;
    }

    .star-picker {
        align-items: center;
        gap: 6px;
    }

    .star-btn {
        background: transparent;
        border: none;
        padding: 2px 4px;
        font-size: 28px;
        line-height: 1;
        color: rgba(255, 255, 255, 0.22);
        cursor: pointer;
        transition: transform 0.16s cubic-bezier(0.22, 1, 0.36, 1),
                    color 0.16s ease,
                    text-shadow 0.16s ease;
    }

    .star-btn:hover {
        transform: scale(1.22);
    }

    .star-btn.star-active {
        color: #ffbe3b;
        text-shadow: 0 0 12px rgba(255, 190, 59, 0.55);
    }

    .star-btn.star-hover {
        color: #ffd66b;
    }

    .star-btn:disabled {
        opacity: 0.6;
        cursor: wait;
    }

    .clear-vote-btn {
        width: 24px;
        height: 24px;
        border-radius: 50%;
        border: 1px solid rgba(255, 255, 255, 0.16);
        background: rgba(255, 255, 255, 0.06);
        color: var(--third-text-color);
        font-size: 15px;
        line-height: 1;
        cursor: pointer;
        transition: background 0.16s ease, color 0.16s ease;
    }

    .clear-vote-btn:hover {
        background: rgba(var(--accent-deep-rgb), 0.8);
        color: #fff;
        border-color: transparent;
    }

    .user-rating-hint {
        font-size: 12px;
        font-weight: 600;
        color: var(--third-text-color);
        min-height: 16px;
    }
</style>
