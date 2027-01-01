import utils from "./utils";

const PLAYBACK_CACHE_TTL_MS = 10 * 60 * 1000;
const PLAYBACK_CACHE_MAX = 48;
const playbackCache = new Map(); // key -> { expiresAt, links }
const playbackInflight = new Map(); // key -> Promise

export function getStreamFormat({ src, type }) {
    const mime = type?.split(";")[0].trim().toLowerCase();
    if (mime === "hls" || mime?.endsWith("mpegurl")) return "hls";
    if (mime === "mp4" || mime?.startsWith("video/") || mime?.startsWith("audio/")) return "native";

    const path = new URL(src).pathname.toLowerCase();
    if (path.endsWith(".m3u8")) return "hls";
    if (/\.(mp4|m4v|webm|mov|ogv|ogg)$/.test(path)) return "native";
    return "unknown";
}

function resolveRawLinks(url, sourceName, signal) {
    const key = `${sourceName}|${url}`;
    const now = Date.now();
    const cached = playbackCache.get(key);
    if (cached && cached.expiresAt > now) {
        return Promise.resolve(cached.links);
    }
    if (cached) playbackCache.delete(key);

    if (playbackInflight.has(key)) {
        return playbackInflight.get(key);
    }

    let promise;
    switch (sourceName) {
        case "Kodik":
            promise = window.mediaParser.kodik(url);
            break;
        case "Liberty":
        case "Libria":
            promise = utils.fallback(() => window.mediaParser.libria(url), 2, signal);
            break;
        case "Sibnet":
            promise = window.mediaParser.sibnet(url);
            break;
        default:
            return Promise.resolve(null);
    }

    const tracked = Promise.resolve(promise)
        .then((links) => {
            if (links && typeof links === "object" && Object.keys(links).length > 0) {
                if (playbackCache.size >= PLAYBACK_CACHE_MAX) {
                    playbackCache.delete(playbackCache.keys().next().value);
                }
                playbackCache.set(key, { expiresAt: Date.now() + PLAYBACK_CACHE_TTL_MS, links });
            }
            return links;
        })
        .finally(() => {
            playbackInflight.delete(key);
        });

    playbackInflight.set(key, tracked);
    return tracked;
}

export function prefetchEpisodePlayback(url, sourceName, directQualities = null) {
    if (directQualities || !url || !sourceName) return;
    const key = `${sourceName}|${url}`;
    const cached = playbackCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return;
    if (playbackInflight.has(key)) return;
    resolveRawLinks(url, sourceName, undefined).catch(() => {});
}

export async function getEpisodePlayback(url, sourceName, preferredQuality, signal, directQualities = null) {
    signal?.throwIfAborted();
    let links = directQualities && typeof directQualities === "object" ? directQualities : null;
    if (!links) {
        links = await resolveRawLinks(url, sourceName, signal);
    }
    signal?.throwIfAborted();

    const qualities = {};
    for (const [quality, variants] of Object.entries(links ?? {})) {
        const source = variants.find((variant) => variant.src);
        if (source) {
            const src = source.src.startsWith("//") ? `https:${source.src}` : source.src;
            if (URL.canParse(src)) qualities[quality] = { src, type: source.type };
        }
    }

    const sortedDesc = Object.keys(qualities).sort((a, b) => Number(b) - Number(a));
    const quality = [String(preferredQuality || ""), "2160", "1440", "1080", "720", ...sortedDesc]
        .find((option) => option && Object.hasOwn(qualities, option));
    return quality === undefined ? null : { qualities, quality, ...qualities[quality] };
}
