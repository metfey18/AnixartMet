import { Capacitor, CapacitorHttp } from "@capacitor/core";
import { App as CapApp } from "@capacitor/app";
import { Endpoints } from "anixartjs/dist/core/endpoints.js";
import { KodikParser } from "anixartjs/dist/utils/linkParser/kodik.js";
import { SibnetParser } from "anixartjs/dist/utils/linkParser/sibnet.js";
import { AniLibriaParser } from "anixartjs/dist/utils/linkParser/anilibria.js";
import { apiHosts, validArguments, isText } from "../../anixartBridge.js";
import { parseImportContent, fetchProfileList, enrichLibMetadata } from "../../listImportCore.js";
import { MobileWatchTogetherGuest } from "./mobileWtGuest.js";
import { parseWtInvite } from "../wtInvite.js";

const APP_VERSION = "1.3.17";
const GITHUB_REPO = "metfey18/AnixartMet";
const ANIXART_USER_AGENT =
    "AnixartApp/10.0-26090418 (Android 14; SDK 34; arm64-v8a; Pixel 8; ru)";
const FALLBACK_API_HOSTS = ["api-s.anixsekai.com", "api.anixsekai.com", "api.anixart.app"];

function isNativeCapacitor() {
    try {
        return Boolean(Capacitor?.isNativePlatform?.());
    } catch {
        return false;
    }
}

async function nativeHttpRequest(options) {
    if (isNativeCapacitor()) {
        return CapacitorHttp.request({
            connectTimeout: options.timeoutMs || 10000,
            readTimeout: options.timeoutMs || 12000,
            ...options,
        });
    }
    const headers = { ...(options.headers || {}) };
    delete headers["User-Agent"];
    let body = undefined;
    if (options.data !== undefined && options.method && options.method !== "GET") {
        if (options.dataType === "file" && typeof options.data === "string") {
            const bin = atob(options.data);
            const arr = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
            body = arr;
        } else if (typeof options.data === "string") {
            body = options.data;
        } else {
            body = JSON.stringify(options.data);
        }
    }
    const res = await fetch(options.url, {
        method: options.method || "GET",
        headers,
        body,
    });
    const ct = res.headers.get("content-type") || "";
    let data;
    if (options.responseType === "blob") {
        const buf = await res.arrayBuffer();
        let bin = "";
        const bytes = new Uint8Array(buf);
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        data = btoa(bin);
    } else if (ct.includes("application/json")) {
        data = await res.json().catch(() => "");
    } else {
        data = await res.text();
    }
    const outHeaders = {};
    res.headers.forEach((v, k) => {
        outHeaders[k] = v;
    });
    return {
        status: res.status,
        headers: outHeaders,
        url: res.url || options.url,
        data,
    };
}

function createNativeFetch(defaultHeaders = {}) {
    return async (input, init = {}) => {
        const targetUrl = typeof input === "string" ? input : input?.href || String(input);
        const method = (init.method || "GET").toUpperCase();
        const headers = { ...defaultHeaders };
        if (init.headers) {
            if (init.headers instanceof Headers) {
                init.headers.forEach((v, k) => {
                    headers[k] = v;
                });
            } else if (typeof init.headers === "object") {
                for (const [k, v] of Object.entries(init.headers)) {
                    if (v != null) headers[k] = String(v);
                }
            }
        }
        let data = undefined;
        if (init.body != null && method !== "GET" && method !== "HEAD") {
            if (init.body instanceof URLSearchParams) {
                headers["Content-Type"] = headers["Content-Type"] || "application/x-www-form-urlencoded";
                data = init.body.toString();
            } else if (typeof init.body === "string") {
                data = init.body;
            } else {
                data = String(init.body);
            }
        }
        const res = await nativeHttpRequest({
            url: targetUrl,
            method,
            headers,
            data,
            responseType: "text",
        });
        const textData = typeof res.data === "string" ? res.data : JSON.stringify(res.data ?? "");
        const resp = new Response(textData, {
            status: res.status || 200,
            headers: res.headers || {},
        });
        Object.defineProperty(resp, "url", { value: res.url || targetUrl });
        return resp;
    };
}

class MobileAnixartHttpClient {
    constructor(baseUrl, token) {
        this._baseUrl = baseUrl;
        this._token = token;
    }

    setBaseUrl(url) {
        this._baseUrl = url;
    }

    getBaseUrl() {
        return this._baseUrl;
    }

    setToken(token) {
        this._token = token;
    }

    async request(req) {
        const url = new URL(req.path, req.customBaseUrl ?? this._baseUrl);
        const headers = {
            "User-Agent": ANIXART_USER_AGENT,
        };
        if (req.apiVersion) {
            headers["API-Version"] = `v${req.apiVersion}`;
        }
        if (req.query) {
            for (const [k, v] of Object.entries(req.query)) {
                if (v === undefined || v === null) continue;
                url.searchParams.set(k, String(v));
            }
        }
        if (req.auth) {
            if (req.auth.type === "Anixart") {
                if (req.auth.required && !this._token) {
                    throw new Error("Anixart token is required");
                }
                if (this._token) url.searchParams.set("token", this._token);
            } else if (req.auth.type === "Bearer") {
                headers["Authorization"] = `Bearer ${req.auth.token}`;
            }
        }

        let data = undefined;
        let dataType = undefined;
        if (req.body) {
            if (req.body.type === "JSON") {
                headers["Content-Type"] = "application/json";
                data = req.body.data;
            } else if (req.body.type === "URL-Encoded") {
                headers["Content-Type"] = "application/x-www-form-urlencoded";
                const sp = new URLSearchParams();
                for (const [k, v] of Object.entries(req.body.data || {})) {
                    if (v === undefined || v === null) continue;
                    sp.set(k, String(v));
                }
                data = sp.toString();
            } else if (req.body.type === "Image") {
                const imgData = req.body.data;
                const fileObj = imgData?.file || {};
                headers["Content-Type"] = "multipart/form-data";
                dataType = "formData";
                const entries = [
                    {
                        type: "base64File",
                        key: imgData.type || "image",
                        value: fileObj.base64 || "",
                        fileName: imgData.name || "avatar.jpg",
                        contentType: fileObj.mime || "image/jpeg",
                    },
                ];
                for (const [k, v] of Object.entries(imgData.fields ?? {})) {
                    entries.push({ type: "string", key: k, value: String(v) });
                }
                data = entries;
            }
        }

        if (req.headers) {
            for (const [k, v] of Object.entries(req.headers)) {
                headers[k] = String(v);
            }
        }

        const res = await nativeHttpRequest({
            url: url.href,
            method: req.method || "GET",
            headers,
            data,
            dataType,
            timeoutMs: req.timeoutMs || 10000,
        });

        if (res.status < 200 || res.status >= 300) {
            const err = new Error(`HTTP ${res.status}`);
            err.status = res.status;
            throw err;
        }

        let parsed = res.data;
        if (typeof parsed === "string") {
            if (!parsed.trim()) {
                const err = new Error("Empty Anixart response");
                err.status = res.status;
                throw err;
            }
            parsed = JSON.parse(parsed);
        }

        return {
            status: res.status,
            headers: res.headers,
            data: parsed,
        };
    }
}

const mobileClients = new Map();
function getMobileAnixClient(host, token) {
    const key = `${host}|${token || ""}`;
    let client = mobileClients.get(key);
    if (!client) {
        if (mobileClients.size > 12) mobileClients.clear();
        const http = new MobileAnixartHttpClient(`https://${host}`, token);
        client = { http };
        client.endpoints = new Endpoints(client);
        mobileClients.set(key, client);
    }
    return client;
}

function pickLocalFile({ accept = "image/*", maxBytes = 25 * 1024 * 1024, asText = false } = {}) {
    return new Promise((resolve) => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = accept;
        input.style.display = "none";
        document.body.appendChild(input);

        let done = false;
        const finish = (val) => {
            if (done) return;
            done = true;
            input.remove();
            resolve(val);
        };

        input.addEventListener("cancel", () => finish({ canceled: true }));
        input.addEventListener("change", async () => {
            const file = input.files?.[0];
            if (!file) {
                finish({ canceled: true });
                return;
            }
            if (file.size > maxBytes) {
                finish({
                    ok: false,
                    error: `Файл слишком большой (макс. ${Math.round(maxBytes / (1024 * 1024))} МБ)`,
                });
                return;
            }
            try {
                if (asText) {
                    let rawText = "";
                    if (/\.gz$/i.test(file.name) && typeof DecompressionStream === "function") {
                        const ds = file.stream().pipeThrough(new DecompressionStream("gzip"));
                        rawText = await new Response(ds).text();
                    } else {
                        rawText = await file.text();
                    }
                    finish({ ok: true, canceled: false, name: file.name, rawText });
                    return;
                }
                const reader = new FileReader();
                reader.onload = () => {
                    finish({
                        ok: true,
                        canceled: false,
                        name: file.name,
                        mime: file.type || "image/jpeg",
                        dataUrl: String(reader.result || ""),
                    });
                };
                reader.onerror = () => finish({ ok: false, error: "Не удалось прочитать файл" });
                reader.readAsDataURL(file);
            } catch (err) {
                finish({ ok: false, error: err?.message || "Ошибка чтения файла" });
            }
        });
        input.click();
    });
}

// IndexedDB storage for custom mobile wallpaper/video
const BG_DB_NAME = "anixartmet_mobile_bg";
const BG_STORE = "files";

function openBgDb() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(BG_DB_NAME, 1);
        req.onupgradeneeded = () => {
            req.result.createObjectStore(BG_STORE);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function saveBgRecord(record) {
    const db = await openBgDb();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(BG_STORE, "readwrite");
        tx.objectStore(BG_STORE).put(record, "current");
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
    });
}

async function loadBgRecord() {
    const db = await openBgDb();
    return new Promise((resolve) => {
        const tx = db.transaction(BG_STORE, "readonly");
        const req = tx.objectStore(BG_STORE).get("current");
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
    });
}

async function clearBgRecord() {
    const db = await openBgDb();
    return new Promise((resolve) => {
        const tx = db.transaction(BG_STORE, "readwrite");
        tx.objectStore(BG_STORE).delete("current");
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
    });
}

function normalizeAnimeTitle(value) {
    return String(value || "")
        .toLowerCase()
        .replace(/ё/g, "е")
        .replace(/\b(сезон|season|tv|часть|part)\b/gi, " ")
        .replace(/[^a-zа-я0-9]+/gi, " ")
        .trim();
}

function mapTraceMoeResults(json) {
    if (json?.error) throw new Error(String(json.error));
    const raw = Array.isArray(json?.result) ? json.result : [];
    const seen = new Set();
    const out = [];
    for (const r of raw) {
        const anilist = r?.anilist && typeof r.anilist === "object" ? r.anilist : null;
        const key = `${anilist?.id || r?.filename || ""}|${r?.episode ?? ""}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const t = anilist?.title || {};
        const year = anilist?.seasonYear || anilist?.startDate?.year || null;
        out.push({
            anilistId: anilist?.id || null,
            idMal: anilist?.idMal || null,
            titleEnglish: t.english || "",
            titleRomaji: t.romaji || "",
            titleNative: t.native || "",
            synonyms: Array.isArray(anilist?.synonyms) ? anilist.synonyms.slice(0, 5) : [],
            year,
            episodesTotal: anilist?.episodes || null,
            format: anilist?.format || "",
            isAdult: Boolean(anilist?.isAdult),
            cover: anilist?.coverImage?.large || anilist?.coverImage?.medium || "",
            filename: r?.filename || "",
            episode: r?.episode ?? null,
            from: Number.isFinite(r?.from) ? r.from : null,
            to: Number.isFinite(r?.to) ? r.to : null,
            similarity: Number.isFinite(r?.similarity) ? r.similarity : 0,
            previewImage: typeof r?.image === "string" && r.image.startsWith("https://") ? r.image : "",
            previewVideo: typeof r?.video === "string" && r.video.startsWith("https://") ? r.video : "",
        });
        if (out.length >= 8) break;
    }
    return out;
}

function compareSemver(a, b) {
    const pa = String(a || "").replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
    const pb = String(b || "").replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < 3; i++) {
        if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
    }
    return 0;
}

export function installMobileBridge() {
    if (window.anixartBridge) return false;

    window.__ANIXARTMET_MOBILE__ = true;
    document.documentElement.classList.add("is-mobile-app");

    const nativeFetch = createNativeFetch({
        "User-Agent": "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36",
    });

    // Settings store in localStorage
    const SETTINGS_KEY = "mobile_main_settings_v1";
    const readMobileSettings = () => {
        try {
            return {
                EnableRPC: false,
                EnableDevTools: false,
                ...(JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") || {}),
            };
        } catch {
            return { EnableRPC: false, EnableDevTools: false };
        }
    };

    window.settings = {
        getAll: async () => readMobileSettings(),
        get: async (key) => readMobileSettings()[key],
        set: async (key, value) => {
            const cur = readMobileSettings();
            cur[key] = value;
            localStorage.setItem(SETTINGS_KEY, JSON.stringify(cur));
            return true;
        },
    };

    window.prc = {
        getVersions: async () => ({
            chrome: navigator.userAgent.match(/Chrome\/([\d.]+)/)?.[1] || "WebView",
            electron: "Capacitor Android",
            anidesk: APP_VERSION,
            node: "Mobile",
        }),
    };

    window.analytics = { trackEvent: () => Promise.resolve(false) };
    window.discordRPC = { setActivity: async () => false };
    window.mobileSync = {
        getStatus: async () => ({ running: false, port: 48124 }),
        start: async () => ({ running: false, port: 48124 }),
        stop: async () => ({ running: false, port: 48124 }),
        setPositions: async () => false,
        onPositionsUpdated: () => () => {},
    };

    // Fullscreen + landscape lock for mobile player
    const fsListeners = new Set();
    let mobileFullscreen = false;
    const notifyFs = (val) => {
        mobileFullscreen = Boolean(val);
        for (const fn of fsListeners) fn(mobileFullscreen);
    };
    document.addEventListener("fullscreenchange", () => {
        notifyFs(Boolean(document.fullscreenElement));
    });

    window.elecWindow = {
        getSize: async () => [window.innerWidth, window.innerHeight],
        enterFullscreen: async () => {
            try {
                await document.documentElement.requestFullscreen?.();
            } catch {}
            try {
                await screen.orientation?.lock?.("landscape");
            } catch {}
            notifyFs(true);
            return true;
        },
        exitFullscreen: async () => {
            try {
                if (document.fullscreenElement) await document.exitFullscreen?.();
            } catch {}
            try {
                screen.orientation?.unlock?.();
            } catch {}
            notifyFs(false);
            return false;
        },
        isFullscreen: async () => mobileFullscreen || Boolean(document.fullscreenElement),
        setZoomFactor: async (factor) => {
            const clamped = Math.max(0.75, Math.min(1.4, Number(factor) || 1));
            document.documentElement.style.zoom = String(clamped);
            return clamped;
        },
        onFullscreenChange: (cb) => {
            fsListeners.add(cb);
            return () => fsListeners.delete(cb);
        },
    };

    window.titleBarAPI = {
        minimize: async () => {
            try { await CapApp.minimizeApp(); } catch {}
        },
        maximize: async () => {},
        isMaximized: async () => true,
        onMaximizedChange: () => () => {},
        close: async () => {
            try { await CapApp.exitApp(); } catch {}
        },
    };

    window.winApi = {
        openLink: async (link) => {
            if (typeof link === "string" && /^https?:\/\//i.test(link)) {
                window.open(link, "_blank", "noopener,noreferrer");
            }
        },
        showScreenshotFolder: async () => true,
    };

    // Anixart API bridge with mirror fallback
    window.anixartBridge = {
        logRequests: false,
        request: async (host, token, group, method, args) => {
            const cleanHost = apiHosts.includes(host) ? host : "api-s.anixsekai.com";
            if ((token != null && !isText(token, 4096)) || !validArguments(group, method, args)) {
                throw new Error("Invalid Anixart request");
            }
            const candidates = [cleanHost, ...FALLBACK_API_HOSTS.filter((h) => h !== cleanHost)];
            let lastErr = null;
            for (const targetHost of candidates) {
                const client = getMobileAnixClient(targetHost, token ?? undefined);
                try {
                    return await client.endpoints[group][method](...args);
                } catch (err) {
                    lastErr = err;
                    const status = err?.status;
                    if (Number.isInteger(status) && status >= 400 && status < 500 && status !== 403 && status !== 429) {
                        throw err;
                    }
                }
            }
            throw lastErr || new Error("Anixart network request failed");
        },
    };

    // Kodik / Sibnet / AniLibria direct video link parsers
    let cachedKodikEndpoint = "/ftor";
    window.mediaParser = {
        kodik: async (link) => {
            const pageUrl = new URL(link);
            try {
                const links = await KodikParser.getDirectLinks(pageUrl.href, {
                    timeoutMs: 10000,
                    endpointPath: cachedKodikEndpoint,
                    fetch: nativeFetch,
                });
                if (links && Object.keys(links).length) return links;
            } catch {}
            const latest = await KodikParser.getLatestLink(pageUrl.href, {
                timeoutMs: 10000,
                fetch: nativeFetch,
            });
            if (typeof latest === "string" && /^\/[a-zA-Z0-9_-]{2,40}$/.test(latest)) {
                cachedKodikEndpoint = latest;
            }
            return KodikParser.getDirectLinks(pageUrl.href, {
                timeoutMs: 10000,
                endpointPath: cachedKodikEndpoint,
                fetch: nativeFetch,
            });
        },
        sibnet: async (link) => {
            return SibnetParser.getDirectLinks(new URL(link).href, {
                timeoutMs: 10000,
                fetch: nativeFetch,
            });
        },
        libria: async (link) => {
            return AniLibriaParser.getDirectLinks(new URL(link).href, {
                timeoutMs: 10000,
                fetch: nativeFetch,
            });
        },
    };

    // AniLiberty 1080p catalog & direct release episodes
    const fetchJsonSafe = async (url, timeoutMs = 8000) => {
        const res = await nativeHttpRequest({
            url,
            method: "GET",
            headers: { Accept: "application/json" },
            timeoutMs,
        });
        if (res.status < 200 || res.status >= 300) return null;
        return typeof res.data === "string" ? JSON.parse(res.data) : res.data;
    };

    window.libria = {
        catalog: async ({ query = "", sort = "FRESH_AT_DESC", page = 1, limit = 20 } = {}) => {
            const allowed = new Set(["FRESH_AT_DESC", "RATING_DESC", "YEAR_DESC"]);
            const safeSort = allowed.has(sort) ? sort : "FRESH_AT_DESC";
            const safePage = Math.max(1, Math.min(200, Math.floor(Number(page) || 1)));
            const safeLimit = Math.max(1, Math.min(30, Math.floor(Number(limit) || 20)));
            const params = new URLSearchParams();
            params.set("f[sorting]", safeSort);
            params.set("page", String(safePage));
            params.set("limit", String(safeLimit));
            if (query && String(query).trim()) params.set("f[search]", String(query).trim().slice(0, 120));

            const data = await fetchJsonSafe(`https://aniliberty.top/api/v1/anime/catalog/releases?${params.toString()}`);
            if (!data || !Array.isArray(data.data)) throw new Error("Не удалось загрузить каталог AniLibria");
            const items = data.data.map((item) => {
                const posterPath = item?.poster?.optimized?.src || item?.poster?.src || "";
                return {
                    id: item.id,
                    titleRu: item?.name?.main || "",
                    titleOrig: item?.name?.english || item?.name?.alternative || "",
                    year: item?.year ?? null,
                    episodesTotal: item?.episodes_total ?? null,
                    description: item?.description || "",
                    poster: posterPath ? `https://aniliberty.top${posterPath}` : "",
                };
            });
            const pagination = data?.meta?.pagination || {};
            return {
                items,
                page: Number(pagination.current_page || safePage),
                totalPages: Number(pagination.total_pages || safePage),
            };
        },
        getRelease: async (rawId) => {
            const id = Math.floor(Number(rawId));
            if (!Number.isInteger(id) || id < 1) throw new Error("Некорректный ID релиза AniLibria");
            const data = await fetchJsonSafe(`https://aniliberty.top/api/v1/anime/releases/${id}`);
            if (!data || !Array.isArray(data.episodes)) throw new Error("Не удалось получить серии с AniLibria");
            const posterPath = data?.poster?.optimized?.src || data?.poster?.src || "";
            const episodes = data.episodes
                .filter((ep) => ep?.hls_1080 || ep?.hls_720 || ep?.hls_480)
                .sort((a, b) => Number(a.ordinal || 0) - Number(b.ordinal || 0))
                .map((ep) => {
                    const qualities = {};
                    if (ep.hls_1080) qualities["1080"] = [{ src: ep.hls_1080, type: "application/x-mpegURL" }];
                    if (ep.hls_720) qualities["720"] = [{ src: ep.hls_720, type: "application/x-mpegURL" }];
                    if (ep.hls_480) qualities["480"] = [{ src: ep.hls_480, type: "application/x-mpegURL" }];
                    const pos = Number(ep.ordinal || 1);
                    return {
                        position: pos,
                        name: ep.name ? `${pos} серия · ${ep.name}` : `${pos} серия`,
                        url: `https://aniliberty.top/api/v1/anime/releases/${id}?id=${id}`,
                        directQualities: qualities,
                        has1080: Boolean(ep.hls_1080),
                        opening: ep.opening || null,
                        ending: ep.ending || null,
                        source: { id: 900001, name: "Libria", type: { id: 900001, name: "AniLibria (1080p)" } },
                    };
                });
            return {
                id,
                titleRu: data?.name?.main || "",
                titleOrig: data?.name?.english || data?.name?.alternative || "",
                year: data?.year ?? null,
                poster: posterPath ? `https://aniliberty.top${posterPath}` : "",
                episodes,
            };
        },
    };

    // Player tools: OP/ED skip times, screenshot download, CORS-free image data URL for TierList 2K export
    const skipCache = new Map();
    const triggerDataUrlDownload = (dataUrl, filename) => {
        const a = document.createElement("a");
        a.href = dataUrl;
        a.download = filename || `anixartmet_${Date.now()}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        return { ok: true, path: filename, filename, copied: false };
    };

    window.playerTools = {
        saveScreenshot: async ({ dataUrl, filename } = {}) => {
            if (typeof dataUrl !== "string") throw new Error("Empty screenshot");
            return triggerDataUrlDownload(dataUrl, filename || `anixartmet_${Date.now()}.png`);
        },
        captureFrame: async ({ filename } = {}) => {
            const video = document.querySelector("video");
            if (!video || !video.videoWidth) throw new Error("Видео ещё не готово");
            const canvas = document.createElement("canvas");
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            canvas.getContext("2d").drawImage(video, 0, 0);
            return triggerDataUrlDownload(canvas.toDataURL("image/png"), filename || `anixartmet_${Date.now()}.png`);
        },
        fetchImageDataUrl: async (rawUrl) => {
            if (typeof rawUrl !== "string" || !/^https?:\/\//i.test(rawUrl)) return null;
            try {
                const res = await nativeHttpRequest({
                    url: rawUrl,
                    method: "GET",
                    headers: { Referer: "https://anixart.app/" },
                    responseType: "blob",
                    timeoutMs: 9000,
                });
                if (res.status < 200 || res.status >= 300 || !res.data) return null;
                const ct = (res.headers?.["content-type"] || res.headers?.["Content-Type"] || "image/jpeg")
                    .split(";")[0]
                    .trim();
                return `data:${ct.startsWith("image/") ? ct : "image/jpeg"};base64,${res.data}`;
            } catch {
                return null;
            }
        },
        getSkipTimes: async ({ releaseId, titleRu, titleOriginal, year, sourceName, episodeUrl, episodePosition } = {}) => {
            const epPos = Number(episodePosition);
            if (!Number.isInteger(epPos) || epPos < 1) return null;
            try {
                let libriaId = null;
                if ((sourceName === "Libria" || sourceName === "Liberty") && typeof episodeUrl === "string") {
                    try {
                        const idParam = new URL(episodeUrl).searchParams.get("id");
                        if (idParam && /^\d+$/.test(idParam)) libriaId = idParam;
                    } catch {}
                }
                const key = libriaId ? `lib:${libriaId}` : `rel:${releaseId || normalizeAnimeTitle(titleRu || titleOriginal)}`;
                let cached = skipCache.get(key);
                if (!cached || Date.now() - cached.ts > 30 * 60 * 1000) {
                    if (!libriaId) {
                        const wantRu = normalizeAnimeTitle(titleRu);
                        const wantOrig = normalizeAnimeTitle(titleOriginal);
                        const wantYear = year ? Number(year) : null;
                        for (const q of [titleRu, titleOriginal].filter((t) => typeof t === "string" && t.trim().length >= 2)) {
                            const sRes = await fetchJsonSafe(
                                `https://aniliberty.top/api/v1/anime/catalog/releases?f[search]=${encodeURIComponent(q.trim())}&limit=8`,
                            ).catch(() => null);
                            const list = Array.isArray(sRes?.data) ? sRes.data : [];
                            const exact = list.find((item) => {
                                const m = normalizeAnimeTitle(item?.name?.main);
                                const e = normalizeAnimeTitle(item?.name?.english);
                                const titleOk = (wantRu && m === wantRu) || (wantOrig && (e === wantOrig || m === wantOrig));
                                const yearOk = !wantYear || !item?.year || Math.abs(Number(item.year) - wantYear) <= 1;
                                return titleOk && yearOk;
                            });
                            if (exact?.id) {
                                libriaId = String(exact.id);
                                break;
                            }
                        }
                    }
                    if (!libriaId) return null;
                    const relRes = await fetchJsonSafe(`https://aniliberty.top/api/v1/anime/releases/${libriaId}`).catch(() => null);
                    if (!Array.isArray(relRes?.episodes)) return null;
                    cached = { ts: Date.now(), episodes: relRes.episodes };
                    skipCache.set(key, cached);
                }
                const ep = cached.episodes?.find((x) => Number(x?.ordinal) === epPos);
                if (!ep) return null;
                const toSeg = (seg) =>
                    seg && Number.isFinite(seg.start) && Number.isFinite(seg.stop) && seg.stop > seg.start + 3
                        ? { start: seg.start, end: seg.stop }
                        : null;
                const op = toSeg(ep.opening);
                const ed = toSeg(ep.ending);
                return op || ed ? { op, ed } : null;
            } catch {
                return null;
            }
        },
    };

    // Screenshot anime search via trace.moe
    window.screenshotSearch = {
        pickFile: () => pickLocalFile({ accept: "image/png,image/jpeg,image/webp,image/gif,image/bmp", maxBytes: 25 * 1024 * 1024 }),
        searchDataUrl: async (dataUrl) => {
            const m = /^data:(image\/(?:png|jpeg|webp|gif|bmp));base64,([\s\S]+)$/i.exec(String(dataUrl || ""));
            if (!m) return { ok: false, error: "Поддерживаются PNG, JPG, WebP, GIF и BMP" };
            try {
                const res = await nativeHttpRequest({
                    url: "https://api.trace.moe/search?anilistInfo&cutBorders",
                    method: "POST",
                    headers: { "Content-Type": m[1].toLowerCase() },
                    data: m[2],
                    dataType: "file",
                    timeoutMs: 18000,
                });
                if (res.status < 200 || res.status >= 300) {
                    return { ok: false, error: `Ошибка trace.moe (HTTP ${res.status})` };
                }
                const json = typeof res.data === "string" ? JSON.parse(res.data) : res.data;
                return { ok: true, results: mapTraceMoeResults(json) };
            } catch (err) {
                return { ok: false, error: err?.message || "Не удалось связаться с trace.moe" };
            }
        },
        searchUrl: async (rawUrl) => {
            try {
                const parsed = new URL(String(rawUrl || "").trim());
                const json = await fetchJsonSafe(
                    `https://api.trace.moe/search?anilistInfo&cutBorders&url=${encodeURIComponent(parsed.href)}`,
                    18000,
                );
                if (!json) return { ok: false, error: "Не удалось распознать по ссылке" };
                return { ok: true, results: mapTraceMoeResults(json) };
            } catch (err) {
                return { ok: false, error: err?.message || "Введите корректную ссылку на картинку" };
            }
        },
    };

    // Profile avatar picker & upload
    window.profileTools = {
        pickAvatarFile: () => pickLocalFile({ accept: "image/png,image/jpeg,image/webp,image/gif", maxBytes: 10 * 1024 * 1024 }),
        uploadAvatarData: async (host, token, payload) => {
            if (!token) return { ok: false, error: "Нужно войти в аккаунт" };
            const dataUrl = payload?.dataUrl || "";
            const m = /^data:(image\/(?:png|jpeg|webp));base64,([\s\S]+)$/.exec(dataUrl);
            if (!m) return { ok: false, error: "Некорректные данные изображения" };
            const mime = m[1];
            const base64 = m[2];
            const ext = mime === "image/png" ? ".png" : mime === "image/webp" ? ".webp" : ".jpg";
            const fileName = `avatar${ext}`;
            try {
                const cleanHost = apiHosts.includes(host) ? host : "api-s.anixsekai.com";
                const client = getMobileAnixClient(cleanHost, token);
                const res = await client.endpoints.profilePreference.avatarEdit({ base64, mime }, fileName);
                if (res?.code === 0) {
                    const myRes = await client.endpoints.profilePreference.my().catch(() => null);
                    return { ok: true, avatarUrl: myRes?.avatar || null, previewDataUrl: dataUrl };
                }
                return { ok: false, error: `Anixart отклонил загрузку (код ${res?.code ?? "unknown"})` };
            } catch (err) {
                return { ok: false, error: err?.message || "Ошибка при загрузке аватарки" };
            }
        },
        deleteAvatar: async (host, token) => {
            if (!token) return { ok: false, error: "Нужно войти в аккаунт" };
            try {
                const cleanHost = apiHosts.includes(host) ? host : "api-s.anixsekai.com";
                const client = getMobileAnixClient(cleanHost, token);
                const res = await client.endpoints.profilePreference.avatarDelete();
                return res?.code === 0 ? { ok: true } : { ok: false, error: `Код ошибки: ${res?.code}` };
            } catch (err) {
                return { ok: false, error: err?.message || "Ошибка при удалении" };
            }
        },
    };

    // Custom wallpaper/video via IndexedDB
    window.appearance = {
        pickBackground: async () => {
            const picked = await pickLocalFile({
                accept: "image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm",
                maxBytes: 35 * 1024 * 1024,
            });
            if (picked?.canceled) return { canceled: true };
            if (!picked?.ok || !picked.dataUrl) throw new Error(picked?.error || "Не удалось выбрать фон");
            const isVideo = /^data:video\//i.test(picked.dataUrl);
            const record = { url: picked.dataUrl, isVideo, mime: picked.mime, name: picked.name };
            await saveBgRecord(record);
            return { canceled: false, ...record };
        },
        loadBackground: () => loadBgRecord(),
        clearBackground: () => clearBgRecord(),
    };

    // Library import (Shikimori, MyAnimeList, AniList, MangaLib/AnimeLib, AnimeGO)
    window.listImport = {
        fetchProfile: (source, input) => fetchProfileList(source, input, nativeFetch),
        pickFile: async (defaultStatus = 3) => {
            const picked = await pickLocalFile({
                accept: ".json,.xml,.gz,.csv,.tsv,.txt,application/json,text/xml,text/plain,text/csv",
                maxBytes: 25 * 1024 * 1024,
                asText: true,
            });
            if (picked?.canceled) return { canceled: true };
            if (!picked?.ok) throw new Error(picked?.error || "Не удалось прочитать файл");
            const parsed = parseImportContent(picked.rawText, picked.name.replace(/\.gz$/i, ""), defaultStatus);
            return { canceled: false, fileName: picked.name, ...parsed };
        },
        parseText: async (rawText, defaultStatus = 3, fileName = "pasted.txt") =>
            parseImportContent(rawText, fileName, defaultStatus),
        saveReport: async (lines) => {
            const blob = new Blob(["\uFEFF" + (Array.isArray(lines) ? lines : []).join("\r\n")], {
                type: "text/plain;charset=utf-8",
            });
            const url = URL.createObjectURL(blob);
            triggerDataUrlDownload(url, "anixartmet-unmatched.txt");
            setTimeout(() => URL.revokeObjectURL(url), 5000);
            return { canceled: false, filePath: "anixartmet-unmatched.txt" };
        },
        enrichLib: (slug, libKind) => enrichLibMetadata(slug, libKind, nativeFetch),
    };

    // Watch Together Guest + anixartmet:// deep-link support
    const wtListeners = new Set();
    let pendingInvite = null;
    const emitWt = (ev) => {
        for (const fn of wtListeners) fn(ev);
    };
    const wtGuest = new MobileWatchTogetherGuest(emitWt);

    window.watchTogether = {
        getState: async () => wtGuest.getState(),
        getAddresses: async () => [],
        consumePendingInvite: async () => {
            const cur = pendingInvite;
            pendingInvite = null;
            return cur;
        },
        hostRoom: (opts) => wtGuest.hostRoom(opts),
        joinRoom: (opts) => wtGuest.joinRoom(opts),
        leaveRoom: () => wtGuest.leaveRoom(true),
        startTunnel: async () => {
            throw new Error("Туннель доступен только на ПК-хосте");
        },
        stopTunnel: async () => ({ status: "idle" }),
        sendChat: (text) => wtGuest.sendChat(text),
        updateProfile: (patch) => wtGuest.updateProfile(patch),
        sendReaction: (emoji) => wtGuest.sendReaction(emoji),
        sendControl: (payload) => wtGuest.sendControl(payload),
        sendMedia: (payload) => wtGuest.sendMedia(payload),
        sendHeartbeat: () => false,
        sendBuffering: (flag) => wtGuest.sendBuffering(flag),
        addSuggestion: (s) => wtGuest.addSuggestion(s),
        voteSuggestion: (id) => wtGuest.voteSuggestion(id),
        removeSuggestion: (id) => wtGuest.removeSuggestion(id),
        requestSync: () => wtGuest.requestSync(),
        onEvent: (cb) => {
            wtListeners.add(cb);
            return () => wtListeners.delete(cb);
        },
    };

    // GitHub updater (checks for Android .apk asset or opens release page)
    window.updater = {
        getInfo: async () => ({
            repo: GITHUB_REPO,
            currentVersion: APP_VERSION,
            releasesUrl: `https://github.com/${GITHUB_REPO}/releases`,
        }),
        check: async () => {
            try {
                const rel = await fetchJsonSafe(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, 9000);
                if (!rel?.tag_name) return { ok: false, error: "Не удалось проверить обновления" };
                const hasUpdate = compareSemver(rel.tag_name, APP_VERSION) > 0;
                const assets = Array.isArray(rel.assets) ? rel.assets : [];
                const apkAsset = assets.find((a) => /\.apk$/i.test(a.name || ""));
                return {
                    ok: true,
                    currentVersion: APP_VERSION,
                    latestTag: rel.tag_name,
                    latestName: rel.name || rel.tag_name,
                    body: rel.body || "",
                    publishedAt: rel.published_at || null,
                    htmlUrl: rel.html_url || `https://github.com/${GITHUB_REPO}/releases`,
                    hasUpdate,
                    assetName: apkAsset?.name || null,
                    assetSize: apkAsset?.size || 0,
                    downloadUrl: apkAsset?.browser_download_url || rel.html_url || `https://github.com/${GITHUB_REPO}/releases`,
                };
            } catch (err) {
                return { ok: false, error: err?.message || "Ошибка проверки обновлений" };
            }
        },
        downloadAndInstall: async (url) => {
            const target = typeof url === "string" && /^https?:\/\//i.test(url)
                ? url
                : `https://github.com/${GITHUB_REPO}/releases/latest`;
            window.open(target, "_blank", "noopener,noreferrer");
            return { ok: true };
        },
        openReleases: async () => {
            window.open(`https://github.com/${GITHUB_REPO}/releases`, "_blank", "noopener,noreferrer");
            return true;
        },
        onProgress: () => () => {},
    };

    // Native Android Back button & anixartmet:// URL open listeners
    if (isNativeCapacitor()) {
        const handleIncomingUrl = (rawUrl) => {
            const parsed = parseWtInvite(rawUrl);
            if (!parsed) return;
            const payload = { address: parsed.address, roomCode: parsed.roomCode };
            pendingInvite = payload;
            emitWt({ type: "invite", payload });
        };

        CapApp.getLaunchUrl?.()
            .then((res) => {
                if (res?.url) handleIncomingUrl(res.url);
            })
            .catch(() => {});

        CapApp.addListener?.("appUrlOpen", (data) => {
            if (data?.url) handleIncomingUrl(data.url);
        });

        CapApp.addListener?.("backButton", () => {
            // 1. Close open fullscreen
            if (document.fullscreenElement) {
                window.elecWindow.exitFullscreen();
                return;
            }
            // 2. Close active modal/backdrop if visible
            const closeBtn = document.querySelector(
                ".wt-close-btn, .crop-close, .notifications-modal-titlebar button:last-child, .modal-background[style*='flex']",
            );
            if (closeBtn) {
                closeBtn.click();
                return;
            }
            // 3. Trigger custom mobile back handler registered by App/Navigation
            if (typeof window.__anixMobileBack === "function" && window.__anixMobileBack()) {
                return;
            }
            CapApp.minimizeApp().catch(() => {});
        });
    }

    return true;
}
