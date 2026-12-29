const STORAGE_KEY = "playbackPositions";
const MAX_ENTRIES = 300;
const MIN_SAVE_SECONDS = 10;
const FINISHED_RATIO = 0.93;

function makeKey(releaseId, sourceId, episodePosition) {
    return `${releaseId}:${sourceId ?? "any"}:${episodePosition}`;
}

function readAll() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
        return {};
    }
}

function writeAll(map, syncToMain = true) {
    try {
        const entries = Object.entries(map);
        let finalMap = map;
        if (entries.length > MAX_ENTRIES) {
            entries.sort((a, b) => (b[1]?.updatedAt || 0) - (a[1]?.updatedAt || 0));
            finalMap = Object.fromEntries(entries.slice(0, MAX_ENTRIES));
        }
        localStorage.setItem(STORAGE_KEY, JSON.stringify(finalMap));
        if (syncToMain && typeof window !== "undefined" && window.mobileSync?.setPositions) {
            window.mobileSync.setPositions(finalMap).catch(() => {});
        }
    } catch {
        // Ignore storage quota or serialization errors.
    }
}

let mobileSyncHooked = false;
export function initMobilePositionsSync() {
    if (mobileSyncHooked || typeof window === "undefined" || !window.mobileSync) return;
    mobileSyncHooked = true;
    // Push current local positions to main process on startup so phone sees them immediately.
    window.mobileSync.setPositions(readAll()).catch(() => {});
    window.mobileSync.onPositionsUpdated((positions) => {
        if (positions && typeof positions === "object" && !Array.isArray(positions)) {
            writeAll(positions, false);
        }
    });
}

export function isSavePositionEnabled(playerSettings) {
    return playerSettings?.savePlaybackPosition ?? true;
}

export function savePlaybackPosition({
    releaseId,
    releaseTitle = "",
    sourceId = null,
    sourceName = "",
    dubberId = null,
    dubberName = "",
    episodePosition,
    episodeName = "",
    currentTime,
    duration,
}) {
    if (releaseId == null || episodePosition == null) return false;
    if (!Number.isFinite(currentTime) || currentTime < 0) return false;

    const map = readAll();
    const key = makeKey(releaseId, sourceId, episodePosition);
    const hasDuration = Number.isFinite(duration) && duration > 0;

    // Clear saved timestamp if watched almost to the end.
    if (hasDuration && currentTime / duration >= FINISHED_RATIO) {
        if (Object.hasOwn(map, key)) {
            delete map[key];
            writeAll(map);
        }
        return false;
    }

    // Do not save tiny accidental starts.
    if (currentTime < MIN_SAVE_SECONDS) {
        return false;
    }

    map[key] = {
        releaseId,
        releaseTitle,
        sourceId: sourceId ?? null,
        sourceName: sourceName || "",
        dubberId: dubberId ?? null,
        dubberName: dubberName || "",
        episodePosition,
        episodeName: episodeName || "",
        currentTime: Math.floor(currentTime),
        duration: hasDuration ? Math.floor(duration) : 0,
        updatedAt: Date.now(),
    };
    writeAll(map);
    return true;
}

export function clearPlaybackPosition(releaseId, sourceId, episodePosition) {
    if (releaseId == null || episodePosition == null) return;
    const map = readAll();
    let changed = false;
    const exactKey = makeKey(releaseId, sourceId, episodePosition);
    if (Object.hasOwn(map, exactKey)) {
        delete map[exactKey];
        changed = true;
    }
    if (changed) writeAll(map);
}

export function getPlaybackPosition(releaseId, sourceId, episodePosition) {
    if (releaseId == null || episodePosition == null) return null;
    const map = readAll();
    const exact = map[makeKey(releaseId, sourceId, episodePosition)];
    if (exact && exact.currentTime >= MIN_SAVE_SECONDS) {
        return exact;
    }
    // Fallback: latest saved timestamp for the same release & episode across sources/dubbers.
    let best = null;
    for (const entry of Object.values(map)) {
        if (!entry || entry.releaseId !== releaseId || entry.episodePosition !== episodePosition) continue;
        if (entry.currentTime < MIN_SAVE_SECONDS) continue;
        if (!best || (entry.updatedAt || 0) > (best.updatedAt || 0)) {
            best = entry;
        }
    }
    return best;
}

export function getLastPositionForRelease(releaseId) {
    if (releaseId == null) return null;
    const map = readAll();
    let best = null;
    for (const entry of Object.values(map)) {
        if (!entry || entry.releaseId !== releaseId) continue;
        if (!entry.currentTime || entry.currentTime < MIN_SAVE_SECONDS) continue;
        if (!best || (entry.updatedAt || 0) > (best.updatedAt || 0)) {
            best = entry;
        }
    }
    return best;
}

export function getPositionsMapForRelease(releaseId) {
    if (releaseId == null) return {};
    const map = readAll();
    const result = {};
    for (const entry of Object.values(map)) {
        if (!entry || entry.releaseId !== releaseId) continue;
        if (!entry.currentTime || entry.currentTime < MIN_SAVE_SECONDS) continue;
        const posKey = String(entry.episodePosition);
        if (!result[posKey] || (entry.updatedAt || 0) > (result[posKey].updatedAt || 0)) {
            result[posKey] = entry;
        }
    }
    return result;
}
