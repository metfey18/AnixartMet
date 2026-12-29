import { getEpisodePlayback } from "./episodePlayback.js";
import utils from "./utils";

function getPreferredQuality() {
    try {
        const raw = localStorage.getItem("playingSettings");
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed?.defaultQuality) return parsed.defaultQuality;
        }
    } catch {
        // ignore invalid localStorage
    }
    return utils.playingDefaultSettings.defaultQuality;
}

export async function resolveRoomMedia(media, signal) {
    if (!media?.releaseId) {
        throw new Error("Нет данных о релизе");
    }

    const releaseRes = await window.anixApi.release.get(media.releaseId, false);
    signal?.throwIfAborted();
    const release = releaseRes?.release;
    if (!release) {
        throw new Error("Не удалось загрузить релиз");
    }

    const typesRes = await window.anixApi.episode.types(media.releaseId);
    signal?.throwIfAborted();
    const types = Array.isArray(typesRes?.types) ? typesRes.types : [];
    if (!types.length) {
        throw new Error("Нет доступных озвучек для этого релиза");
    }

    const dubber =
        (media.dubberId != null ? types.find((t) => t.id === media.dubberId) : null) ??
        (media.dubberName ? types.find((t) => t.name === media.dubberName) : null) ??
        types[0];

    const sourcesRes = await window.anixApi.episode.sources(media.releaseId, dubber.id);
    signal?.throwIfAborted();
    const sources = Array.isArray(sourcesRes?.sources) ? sourcesRes.sources : [];
    if (!sources.length) {
        throw new Error("Нет доступных источников видео");
    }

    const source =
        (media.sourceId != null ? sources.find((s) => s.id === media.sourceId) : null) ??
        (media.sourceName ? sources.find((s) => s.name === media.sourceName) : null) ??
        sources[0];

    const episodesRes = await window.anixApi.episode.episodes(media.releaseId, dubber.id, source.id);
    signal?.throwIfAborted();
    const rawEpisodes = Array.isArray(episodesRes?.episodes) ? episodesRes.episodes : [];
    if (!rawEpisodes.length) {
        throw new Error("Серии не найдены");
    }

    const episodes = rawEpisodes.map((ep) =>
        ep.source?.name ? ep : { ...ep, source: { ...source, type: ep.source?.type ?? dubber } }
    );

    const episode =
        episodes.find((ep) => ep.position === media.episodePosition) ??
        (media.episodeName ? episodes.find((ep) => ep.name === media.episodeName) : null) ??
        episodes[0];

    const playback = await getEpisodePlayback(
        episode.url,
        source.name,
        getPreferredQuality(),
        signal
    );
    signal?.throwIfAborted();

    if (!playback) {
        throw new Error(`Не удалось получить ссылку на серию (${source.name})`);
    }

    return {
        release,
        episodes,
        episode,
        source: { ...source, type: dubber },
        playback,
    };
}
