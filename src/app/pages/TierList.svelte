<script>
    import { onMount, onDestroy } from "svelte";
    import MetaInfo from "../components/gui/MetaInfo.svelte";
    import AuthPlaceholder from "./AuthPlaceholder.svelte";

    const STORAGE_KEY = "tierlist_state_v1";
    const COLOR_PRESETS = [
        "#ff7f7f", "#ffbf7f", "#ffdf7f", "#ffff7f", "#bfff7f",
        "#7fff7f", "#7fffff", "#7fbfff", "#bf7fff", "#ff7fbf",
    ];
    const DEFAULT_TIERS = [
        { id: "tier_s", label: "S", color: "#ff7f7f" },
        { id: "tier_a", label: "A", color: "#ffbf7f" },
        { id: "tier_b", label: "B", color: "#ffdf7f" },
        { id: "tier_c", label: "C", color: "#ffff7f" },
        { id: "tier_d", label: "D", color: "#bfff7f" },
    ];

    function loadSaved() {
        try {
            const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
            if (raw && Array.isArray(raw.tiers) && raw.tiers.length > 0 && raw.placements) {
                return {
                    title: typeof raw.title === "string" ? raw.title : "Мой тир-лист аниме",
                    source: ["both", "favorites", "watched"].includes(raw.source) ? raw.source : "both",
                    tiers: raw.tiers.map((t) => ({
                        id: String(t.id),
                        label: String(t.label || "?").slice(0, 24),
                        color: /^#[0-9a-fA-F]{6}$/.test(t.color) ? t.color : "#ff7f7f",
                    })),
                    placements: typeof raw.placements === "object" && raw.placements !== null ? raw.placements : {},
                    hiddenIds: Array.isArray(raw.hiddenIds) ? Array.from(new Set(raw.hiddenIds.map(Number).filter((n) => Number.isFinite(n) && n > 0))) : [],
                };
            }
        } catch {
            // ignore
        }
        return {
            title: "Мой тир-лист аниме",
            source: "both",
            tiers: DEFAULT_TIERS.map((t) => ({ ...t })),
            placements: {},
            hiddenIds: [],
        };
    }

    const saved = loadSaved();
    let boardTitle = saved.title;
    let source = saved.source; // "both" | "favorites" | "watched"
    let tiers = saved.tiers;
    let placements = saved.placements; // { [tierId]: number[] }
    let hiddenIds = saved.hiddenIds; // number[]
    let showHiddenPanel = false;
    let itemsById = new Map(); // id -> { id, title, image, year, grade, isFav, isWatched }
    let allIds = [];

    let loading = false;
    let loadError = "";
    let poolSearch = "";
    let dragItemId = null;
    let dragFromTier = null; // tierId | "pool"
    let dragOverTier = null; // tierId | "pool"
    let dragOverItemId = null;
    let dragActive = false; // true once pointer passes threshold
    let dragStartX = 0;
    let dragStartY = 0;
    let dragClientX = 0;
    let dragClientY = 0;
    let dragPendingId = null;
    let dragPendingTier = null;
    let dragGhostItem = null;
    let autoScrollRaf = null;
    let scrollContainer = null;

    let editingTierId = null;
    let quickMenu = null; // { id, x, y }
    let exporting = false;
    let exportProgress = "";
    let toast = null; // { text, path }
    let toastTimer = null;
    let boardEl = null;
    const posterDataUrlCache = new Map();

    function showToast(text, path = "", undoFn = null) {
        toast = { text, path, undoFn };
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            toast = null;
        }, undoFn ? 6000 : 4000);
    }

    function persist() {
        try {
            localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify({
                    title: boardTitle,
                    source,
                    tiers,
                    placements,
                    hiddenIds,
                })
            );
        } catch {
            // ignore quota errors
        }
    }

    function normalizeRelease(rel, flags = {}) {
        if (!rel?.id) return null;
        return {
            id: Number(rel.id),
            title: rel.title_ru || rel.title_original || `Релиз #${rel.id}`,
            image: rel.image || "",
            year: rel.year || "",
            grade: typeof rel.grade === "number" ? rel.grade.toFixed(1) : "",
            isFav: Boolean(flags.isFav),
            isWatched: Boolean(flags.isWatched),
        };
    }

    async function fetchAllFavorites(maxPages = 12) {
        const list = [];
        const seen = new Set();
        for (let page = 0; page < maxPages; page++) {
            const res = await anixApi.favorite.all(1, 0, page).catch(() => null);
            const batch = Array.isArray(res?.content) ? res.content : [];
            if (!batch.length) break;
            let added = 0;
            for (const rel of batch) {
                if (rel?.id && !seen.has(rel.id)) {
                    seen.add(rel.id);
                    list.push(rel);
                    added++;
                }
            }
            if (!added || batch.length < 25) break;
        }
        return list;
    }

    async function fetchAllWatched(maxPages = 12) {
        const list = [];
        const seen = new Set();
        for (let page = 0; page < maxPages; page++) {
            const res = await anixApi.profileList.get(3, page, 1).catch(() => null);
            const batch = Array.isArray(res?.content) ? res.content : [];
            if (!batch.length) break;
            let added = 0;
            for (const rel of batch) {
                if (rel?.id && !seen.has(rel.id)) {
                    seen.add(rel.id);
                    list.push(rel);
                    added++;
                }
            }
            if (!added || batch.length < 25) break;
        }
        return list;
    }

    async function loadLists() {
        if (!window.anixSession?.id) return;
        loading = true;
        loadError = "";
        try {
            const [favs, watched] = await Promise.all([
                source === "both" || source === "favorites" ? fetchAllFavorites() : Promise.resolve([]),
                source === "both" || source === "watched" ? fetchAllWatched() : Promise.resolve([]),
            ]);

            const map = new Map();
            for (const rel of favs) {
                const item = normalizeRelease(rel, { isFav: true, isWatched: false });
                if (item) map.set(item.id, item);
            }
            for (const rel of watched) {
                if (map.has(Number(rel?.id))) {
                    map.get(Number(rel.id)).isWatched = true;
                } else {
                    const item = normalizeRelease(rel, { isFav: false, isWatched: true });
                    if (item) map.set(item.id, item);
                }
            }

            itemsById = map;
            allIds = Array.from(map.keys());

            // Ensure every tier has an array entry and excludes hidden items
            const hiddenLookup = new Set(hiddenIds);
            const nextPlacements = {};
            const tierIdSet = new Set(tiers.map((t) => t.id));
            for (const t of tiers) {
                const arr = Array.isArray(placements[t.id]) ? placements[t.id] : [];
                nextPlacements[t.id] = arr.map(Number).filter((id) => map.has(id) && !hiddenLookup.has(id));
            }
            // Keep clean even if a tier was removed
            for (const k of Object.keys(nextPlacements)) {
                if (!tierIdSet.has(k)) delete nextPlacements[k];
            }
            placements = nextPlacements;
            persist();
        } catch (err) {
            loadError = err?.message || "Не удалось загрузить списки из Anixart";
        } finally {
            loading = false;
        }
    }

    function switchSource(next) {
        if (source === next) return;
        source = next;
        persist();
        loadLists();
    }

    $: hiddenSet = new Set(hiddenIds);
    $: visibleCount = allIds.filter((id) => !hiddenSet.has(id)).length;
    $: hiddenItems = hiddenIds.map((id) => itemsById.get(id)).filter(Boolean);

    $: placedSet = (() => {
        const set = new Set();
        for (const t of tiers) {
            for (const id of placements[t.id] || []) set.add(id);
        }
        return set;
    })();

    $: poolItems = (() => {
        const q = poolSearch.trim().toLowerCase();
        const result = [];
        for (const id of allIds) {
            if (placedSet.has(id) || hiddenSet.has(id)) continue;
            const item = itemsById.get(id);
            if (!item) continue;
            if (q && !item.title.toLowerCase().includes(q)) continue;
            result.push(item);
        }
        return result;
    })();

    function hideItem(itemId) {
        const id = Number(itemId);
        if (!Number.isFinite(id) || id <= 0) return;
        let prevTierId = null;
        let prevIndex = -1;
        const nextPlacements = {};
        for (const t of tiers) {
            const arr = placements[t.id] || [];
            const idx = arr.indexOf(id);
            if (idx >= 0) {
                prevTierId = t.id;
                prevIndex = idx;
            }
            nextPlacements[t.id] = arr.filter((x) => x !== id);
        }
        placements = nextPlacements;
        if (!hiddenIds.includes(id)) {
            hiddenIds = [...hiddenIds, id];
        }
        persist();
        const title = itemsById.get(id)?.title || "Аниме";
        showToast(`«${title}» удалено из тир-листа`, "", () => restoreHiddenItem(id, prevTierId, prevIndex));
    }

    function restoreHiddenItem(itemId, prevTierId = null, prevIndex = -1) {
        const id = Number(itemId);
        hiddenIds = hiddenIds.filter((x) => x !== id);
        if (prevTierId && Object.hasOwn(placements, prevTierId)) {
            const arr = [...(placements[prevTierId] || [])].filter((x) => x !== id);
            if (prevIndex >= 0 && prevIndex <= arr.length) arr.splice(prevIndex, 0, id);
            else arr.push(id);
            placements = { ...placements, [prevTierId]: arr };
        }
        persist();
        if (toast?.undoFn) toast = null;
    }

    function restoreAllHidden() {
        hiddenIds = [];
        showHiddenPanel = false;
        persist();
        showToast("Все скрытые аниме возвращены в список");
    }

    function moveItem(itemId, targetTierId, beforeItemId = null) {
        const id = Number(itemId);
        if (!itemsById.has(id)) return;

        const next = {};
        for (const t of tiers) {
            next[t.id] = (placements[t.id] || []).filter((x) => x !== id);
        }

        if (targetTierId && targetTierId !== "pool" && Object.hasOwn(next, targetTierId)) {
            const arr = next[targetTierId];
            if (beforeItemId != null && beforeItemId !== id) {
                const idx = arr.indexOf(Number(beforeItemId));
                if (idx >= 0) arr.splice(idx, 0, id);
                else arr.push(id);
            } else {
                arr.push(id);
            }
        }

        placements = next;
        persist();
    }

    function getScrollContainer() {
        if (scrollContainer && document.body.contains(scrollContainer)) return scrollContainer;
        scrollContainer = document.getElementById("viewport") || document.scrollingElement || document.documentElement;
        return scrollContainer;
    }

    function updateDropTargetAt(x, y) {
        if (!dragActive) return;
        const el = document.elementFromPoint(x, y);
        if (!el) {
            dragOverTier = null;
            dragOverItemId = null;
            return;
        }
        const cardEl = el.closest?.(".tl-card[data-tier-id]");
        if (cardEl) {
            const tierId = cardEl.getAttribute("data-tier-id");
            const targetId = Number(cardEl.getAttribute("data-item-id"));
            dragOverTier = tierId || null;
            dragOverItemId = tierId && tierId !== "pool" && Number.isFinite(targetId) && targetId !== dragItemId ? targetId : null;
            return;
        }
        const rowEl = el.closest?.("[data-tier-id]");
        if (rowEl) {
            dragOverTier = rowEl.getAttribute("data-tier-id") || null;
            dragOverItemId = null;
            return;
        }
        dragOverTier = null;
        dragOverItemId = null;
    }

    function autoScrollTick() {
        if (!dragActive) {
            autoScrollRaf = null;
            return;
        }
        const scroller = getScrollContainer();
        if (scroller) {
            const rect = scroller === document.documentElement || scroller === document.body
                ? { top: 0, bottom: window.innerHeight }
                : scroller.getBoundingClientRect();
            const edge = 84;
            let delta = 0;
            if (dragClientY < rect.top + edge) {
                const factor = Math.max(0, Math.min(1, (rect.top + edge - dragClientY) / edge));
                delta = -Math.round(6 + factor * 18);
            } else if (dragClientY > rect.bottom - edge) {
                const factor = Math.max(0, Math.min(1, (dragClientY - (rect.bottom - edge)) / edge));
                delta = Math.round(6 + factor * 18);
            }
            if (delta !== 0) {
                const prev = scroller.scrollTop;
                scroller.scrollTop += delta;
                if (scroller.scrollTop !== prev) {
                    updateDropTargetAt(dragClientX, dragClientY);
                }
            }
        }
        autoScrollRaf = requestAnimationFrame(autoScrollTick);
    }

    function startDragListeners() {
        window.addEventListener("pointermove", onWindowPointerMove, { passive: true });
        window.addEventListener("pointerup", onWindowPointerUp);
        window.addEventListener("pointercancel", onWindowPointerCancel);
        window.addEventListener("wheel", onWindowWheel, { passive: false, capture: true });
        window.addEventListener("keydown", onWindowKeyDown);
        window.addEventListener("blur", resetDragState);
    }

    function stopDragListeners() {
        window.removeEventListener("pointermove", onWindowPointerMove);
        window.removeEventListener("pointerup", onWindowPointerUp);
        window.removeEventListener("pointercancel", onWindowPointerCancel);
        window.removeEventListener("wheel", onWindowWheel, { capture: true });
        window.removeEventListener("keydown", onWindowKeyDown);
        window.removeEventListener("blur", resetDragState);
    }

    function resetDragState() {
        stopDragListeners();
        if (autoScrollRaf != null) {
            cancelAnimationFrame(autoScrollRaf);
            autoScrollRaf = null;
        }
        document.body.classList.remove("tl-dragging-body");
        dragPendingId = null;
        dragPendingTier = null;
        dragActive = false;
        dragItemId = null;
        dragFromTier = null;
        dragOverTier = null;
        dragOverItemId = null;
        dragGhostItem = null;
    }

    function onCardPointerDown(e, itemId, fromTier) {
        if (e.button !== 0) return;
        if (e.target?.closest?.(".tl-card-remove")) return;
        e.preventDefault();
        dragPendingId = Number(itemId);
        dragPendingTier = fromTier;
        dragStartX = e.clientX;
        dragStartY = e.clientY;
        dragClientX = e.clientX;
        dragClientY = e.clientY;
        quickMenu = null;
        startDragListeners();
    }

    function onWindowPointerMove(e) {
        dragClientX = e.clientX;
        dragClientY = e.clientY;
        if (!dragActive) {
            if (dragPendingId == null) return;
            const dist = Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY);
            if (dist < 5) return;
            dragActive = true;
            dragItemId = dragPendingId;
            dragFromTier = dragPendingTier;
            dragGhostItem = itemsById.get(dragItemId) || null;
            document.body.classList.add("tl-dragging-body");
            if (autoScrollRaf == null) {
                autoScrollRaf = requestAnimationFrame(autoScrollTick);
            }
        }
        updateDropTargetAt(e.clientX, e.clientY);
    }

    function onWindowWheel(e) {
        if (!dragActive) return;
        const scroller = getScrollContainer();
        if (!scroller) return;
        e.preventDefault();
        const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? window.innerHeight : 1;
        scroller.scrollTop += e.deltaY * unit;
        updateDropTargetAt(dragClientX, dragClientY);
    }

    function onWindowKeyDown(e) {
        if (e.key === "Escape" && (dragActive || dragPendingId != null)) {
            resetDragState();
        }
    }

    function onWindowPointerUp() {
        if (dragActive && dragItemId != null && dragOverTier) {
            moveItem(dragItemId, dragOverTier, dragOverItemId);
        }
        resetDragState();
    }

    function onWindowPointerCancel() {
        resetDragState();
    }

    function openQuickMenu(e, itemId) {
        e.preventDefault();
        e.stopPropagation();
        const x = Math.min(window.innerWidth - 210, e.clientX);
        const y = Math.min(window.innerHeight - 280, e.clientY);
        quickMenu = { id: Number(itemId), x, y };
    }

    function closeQuickMenu() {
        quickMenu = null;
    }

    function addTier() {
        const id = "tier_" + Date.now();
        const color = COLOR_PRESETS[tiers.length % COLOR_PRESETS.length];
        tiers = [...tiers, { id, label: "NEW", color }];
        placements = { ...placements, [id]: [] };
        editingTierId = id;
        persist();
    }

    function deleteTier(tierId) {
        if (tiers.length <= 1) return;
        const next = { ...placements };
        delete next[tierId];
        tiers = tiers.filter((t) => t.id !== tierId);
        placements = next;
        if (editingTierId === tierId) editingTierId = null;
        persist();
    }

    function clearTier(tierId) {
        placements = { ...placements, [tierId]: [] };
        persist();
    }

    function moveTierRow(index, delta) {
        const target = index + delta;
        if (target < 0 || target >= tiers.length) return;
        const copy = [...tiers];
        const [item] = copy.splice(index, 1);
        copy.splice(target, 0, item);
        tiers = copy;
        persist();
    }

    function updateTier(tierId, patch) {
        tiers = tiers.map((t) => (t.id === tierId ? { ...t, ...patch } : t));
        persist();
    }

    function resetPlacements() {
        const next = {};
        for (const t of tiers) next[t.id] = [];
        placements = next;
        persist();
        showToast("Все аниме возвращены в общий список");
    }

    function loadImageFromSrc(src, useCrossOrigin = false) {
        return new Promise((resolve) => {
            const img = new Image();
            if (useCrossOrigin) img.crossOrigin = "anonymous";
            const timer = setTimeout(() => resolve(null), 6000);
            img.onload = () => {
                clearTimeout(timer);
                resolve(img);
            };
            img.onerror = () => {
                clearTimeout(timer);
                resolve(null);
            };
            img.src = src;
        });
    }

    async function loadPosterForCanvas(url) {
        if (!url) return null;

        // 1. Cached data URL (instant on repeated exports)
        if (posterDataUrlCache.has(url)) {
            return await loadImageFromSrc(posterDataUrlCache.get(url), false);
        }

        // 2. Fetch via Electron main process (bypasses CDN CORS so posters actually render!)
        if (window.playerTools?.fetchImageDataUrl) {
            try {
                const dataUrl = await window.playerTools.fetchImageDataUrl(url);
                if (dataUrl) {
                    if (posterDataUrlCache.size > 250) {
                        const firstKey = posterDataUrlCache.keys().next().value;
                        posterDataUrlCache.delete(firstKey);
                    }
                    posterDataUrlCache.set(url, dataUrl);
                    const img = await loadImageFromSrc(dataUrl, false);
                    if (img) return img;
                }
            } catch {
                // fallback below
            }
        }

        // 3. Fallback: direct CORS load
        return await loadImageFromSrc(url, true);
    }

    function roundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }

    async function exportTierListPng() {
        if (exporting) return;
        exporting = true;
        exportProgress = "0%";
        editingTierId = null;
        quickMenu = null;
        try {
            const safeTitle = (boardTitle || "tierlist")
                .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
                .replace(/[. ]+$/, "")
                .slice(0, 48) || "tierlist";
            const filename = `AnixartMet_${safeTitle}_${Date.now()}.png`;

            // High-resolution 2K layout (2560px wide, crisp 210x298 posters, 10 per row)
            const boardW = 2560;
            const pad = 32;
            const labelW = 220;
            const rowPadX = 16;
            const rowPadY = 16;
            const rowGap = 8;
            const cellW = 210;
            const cellH = 298;
            const gap = 14;
            const innerW = boardW - pad * 2 - labelW - rowPadX * 2;
            const perRow = Math.max(1, Math.floor((innerW + gap) / (cellW + gap)));

            // Pre-load all placed poster images with bounded concurrency
            const neededIds = [];
            for (const t of tiers) {
                for (const id of placements[t.id] || []) neededIds.push(id);
            }
            const loadedImgs = new Map();
            let doneCount = 0;
            const totalCount = neededIds.length;
            const concurrency = 8;
            let cursor = 0;

            async function worker() {
                while (cursor < neededIds.length) {
                    const id = neededIds[cursor++];
                    const item = itemsById.get(id);
                    if (item?.image) {
                        const img = await loadPosterForCanvas(item.image);
                        if (img) loadedImgs.set(id, img);
                    }
                    doneCount++;
                    if (totalCount > 0) {
                        exportProgress = `${doneCount}/${totalCount}`;
                    }
                }
            }
            await Promise.all(
                Array.from({ length: Math.min(concurrency, Math.max(1, neededIds.length)) }, () => worker())
            );

            // Compute exact dynamic height
            const headerH = 104;
            const footerH = 54;
            let totalH = headerH;
            const rowHeights = tiers.map((t) => {
                const count = (placements[t.id] || []).length;
                const lines = Math.max(1, Math.ceil(count / perRow));
                const h = Math.max(cellH + rowPadY * 2, lines * (cellH + gap) + rowPadY * 2 - gap);
                totalH += h + rowGap;
                return h;
            });
            totalH += footerH;

            const canvas = document.createElement("canvas");
            canvas.width = boardW;
            canvas.height = totalH;
            const ctx = canvas.getContext("2d");
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = "high";

            // Background
            ctx.fillStyle = "#111115";
            ctx.fillRect(0, 0, boardW, totalH);

            // Header title
            ctx.fillStyle = "#f2f0ec";
            ctx.font = "bold 44px 'Segoe UI', Inter, sans-serif";
            ctx.textBaseline = "middle";
            ctx.textAlign = "left";
            ctx.fillText(boardTitle || "Мой тир-лист аниме", pad, headerH / 2 + 2);

            ctx.fillStyle = "#9b948b";
            ctx.font = "600 24px 'Segoe UI', Inter, sans-serif";
            ctx.textAlign = "right";
            ctx.fillText("AnixartMet", boardW - pad, headerH / 2 + 2);

            let y = headerH;
            tiers.forEach((tier, tIdx) => {
                const rh = rowHeights[tIdx];
                // Row background
                ctx.fillStyle = "#1a1a20";
                ctx.fillRect(pad, y, boardW - pad * 2, rh);

                // Tier label box
                ctx.fillStyle = tier.color;
                ctx.fillRect(pad, y, labelW, rh);

                ctx.fillStyle = "#171717";
                ctx.font = tier.label.length <= 3
                    ? "bold 62px 'Segoe UI', Inter, sans-serif"
                    : tier.label.length <= 8
                        ? "bold 36px 'Segoe UI', Inter, sans-serif"
                        : "bold 26px 'Segoe UI', Inter, sans-serif";
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText(tier.label, pad + labelW / 2, y + rh / 2, labelW - 20);

                const ids = placements[tier.id] || [];
                ids.forEach((id, i) => {
                    const col = i % perRow;
                    const row = Math.floor(i / perRow);
                    const cx = pad + labelW + rowPadX + col * (cellW + gap);
                    const cy = y + rowPadY + row * (cellH + gap);
                    const img = loadedImgs.get(id);
                    const item = itemsById.get(id);

                    ctx.save();
                    roundRect(ctx, cx, cy, cellW, cellH, 12);
                    ctx.clip();
                    if (img) {
                        const scale = Math.max(cellW / img.width, cellH / img.height);
                        const dw = img.width * scale;
                        const dh = img.height * scale;
                        ctx.drawImage(img, cx + (cellW - dw) / 2, cy + (cellH - dh) / 2, dw, dh);
                    } else {
                        ctx.fillStyle = "#2b2b34";
                        ctx.fillRect(cx, cy, cellW, cellH);
                        ctx.fillStyle = "#eae7e2";
                        ctx.font = "600 18px 'Segoe UI', sans-serif";
                        ctx.textAlign = "center";
                        ctx.fillText((item?.title || "").slice(0, 18), cx + cellW / 2, cy + cellH / 2, cellW - 18);
                    }
                    ctx.restore();

                    // Subtle card border for crisp edges
                    ctx.save();
                    roundRect(ctx, cx, cy, cellW, cellH, 12);
                    ctx.strokeStyle = "rgba(255,255,255,0.08)";
                    ctx.lineWidth = 2;
                    ctx.stroke();
                    ctx.restore();
                });

                y += rh + rowGap;
            });

            ctx.fillStyle = "#7a757d";
            ctx.font = "500 20px 'Segoe UI', sans-serif";
            ctx.textAlign = "right";
            ctx.textBaseline = "middle";
            ctx.fillText(`${neededIds.length} аниме · Создано в AnixartMet`, boardW - pad, totalH - footerH / 2);

            const dataUrl = canvas.toDataURL("image/png");
            const res = await window.playerTools?.saveScreenshot({ dataUrl, filename });
            if (res?.ok) {
                const loadedCount = loadedImgs.size;
                const msg = loadedCount < totalCount
                    ? `Тир-лист сохранён (2560px, ${loadedCount}/${totalCount} постеров)!`
                    : `Тир-лист сохранён в 2K (2560×${totalH}) и скопирован!`;
                showToast(msg, res.path);
            } else {
                throw new Error("Не удалось сохранить PNG");
            }
        } catch (err) {
            console.error("[TierList Export]", err);
            // Fallback: capture visible board element
            if (boardEl && window.playerTools?.captureFrame) {
                const r = boardEl.getBoundingClientRect();
                const res = await window.playerTools.captureFrame({
                    rect: { x: r.left, y: r.top, width: r.width, height: r.height },
                    filename: `AnixartMet_tierlist_${Date.now()}.png`,
                }).catch(() => null);
                if (res?.ok) {
                    showToast("Тир-лист сохранён и скопирован!", res.path);
                } else {
                    showToast("Не удалось сохранить тир-лист");
                }
            } else {
                showToast("Не удалось сохранить тир-лист");
            }
        } finally {
            exporting = false;
            exportProgress = "";
        }
    }

    function onGlobalClick() {
        quickMenu = null;
    }

    onMount(() => {
        window.addEventListener("click", onGlobalClick);
        if (window.anixSession?.id) {
            loadLists();
        }
    });

    onDestroy(() => {
        resetDragState();
        window.removeEventListener("click", onGlobalClick);
        clearTimeout(toastTimer);
    });
</script>

<MetaInfo subTitle="Тир-лист" />

{#if !window.anixSession}
    <AuthPlaceholder />
{:else}
    <div class="tl-page flex-column">
        <div class="tl-topbar flex-row">
            <input
                type="text"
                class="tl-title-input"
                bind:value={boardTitle}
                oninput={persist}
                maxlength="64"
                placeholder="Название тир-листа..."
            />

            <div class="tl-source-pills flex-row">
                <button
                    type="button"
                    class="tl-pill"
                    class:tl-pill-active={source === "both"}
                    onclick={() => switchSource("both")}
                >
                    Всё
                </button>
                <button
                    type="button"
                    class="tl-pill"
                    class:tl-pill-active={source === "favorites"}
                    onclick={() => switchSource("favorites")}
                >
                    Избранное
                </button>
                <button
                    type="button"
                    class="tl-pill"
                    class:tl-pill-active={source === "watched"}
                    onclick={() => switchSource("watched")}
                >
                    Просмотрено
                </button>
            </div>

            <div class="tl-actions flex-row">
                <button type="button" class="tl-btn" onclick={loadLists} disabled={loading}>
                    {loading ? "..." : "↻ Обновить"}
                </button>
                <button type="button" class="tl-btn" onclick={addTier}>
                    + Тир
                </button>
                <button type="button" class="tl-btn" onclick={resetPlacements}>
                    Сбросить
                </button>
                <button
                    type="button"
                    class="tl-btn tl-btn-primary"
                    disabled={exporting || placedSet.size === 0}
                    onclick={exportTierListPng}
                >
                    {exporting ? `Сохраняю ${exportProgress}...` : "Сохранить PNG (2K)"}
                </button>
            </div>
        </div>

        {#if toast}
            <div class="tl-toast flex-row">
                <span>{toast.text}</span>
                {#if toast.undoFn}
                    <button
                        type="button"
                        class="tl-toast-btn"
                        onclick={() => {
                            const fn = toast.undoFn;
                            toast = null;
                            fn?.();
                        }}
                    >
                        Отменить
                    </button>
                {/if}
                {#if toast.path}
                    <button
                        type="button"
                        class="tl-toast-btn"
                        onclick={() => window.winApi?.showScreenshotFolder(toast.path)}
                    >
                        Открыть
                    </button>
                {/if}
            </div>
        {/if}

        {#if loadError}
            <div class="tl-error">{loadError}</div>
        {/if}

        <div class="tl-hint">
            Перетаскивай постеры в нужные тиры мышкой. Правый клик по постеру — быстрый выбор тира или переход к релизу.
        </div>

        <div class="tl-board flex-column" bind:this={boardEl}>
            {#each tiers as tier, idx (tier.id)}
                {@const rowIds = placements[tier.id] || []}
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <div
                    class="tl-row flex-row"
                    class:tl-row-dragover={dragActive && dragOverTier === tier.id}
                    data-tier-id={tier.id}
                >
                    <div class="tl-label-cell" style="background: {tier.color};">
                        {#if editingTierId === tier.id}
                            <input
                                type="text"
                                class="tl-label-edit"
                                maxlength="24"
                                value={tier.label}
                                oninput={(e) => updateTier(tier.id, { label: e.currentTarget.value })}
                                onkeydown={(e) => { if (e.key === "Enter" || e.key === "Escape") editingTierId = null; }}
                                onblur={() => (editingTierId = null)}
                            />
                        {:else}
                            <span
                                class="tl-label-text"
                                class:tl-label-small={tier.label.length > 3}
                                ondblclick={() => (editingTierId = tier.id)}
                                title="Двойной клик — переименовать"
                            >
                                {tier.label}
                            </span>
                        {/if}
                    </div>

                    <div class="tl-items flex-row">
                        {#each rowIds as id (id)}
                            {@const item = itemsById.get(id)}
                            {#if item}
                                <div
                                    class="tl-card"
                                    class:tl-card-dragging={dragActive && dragItemId === item.id}
                                    class:tl-card-drop-before={dragActive && dragOverTier === tier.id && dragOverItemId === id}
                                    data-tier-id={tier.id}
                                    data-item-id={item.id}
                                    title={item.title}
                                    onpointerdown={(e) => onCardPointerDown(e, item.id, tier.id)}
                                    oncontextmenu={(e) => openQuickMenu(e, item.id)}
                                >
                                    <img
                                        src={item.image || "./assets/images/no_image.jpg"}
                                        alt={item.title}
                                        loading="lazy"
                                        decoding="async"
                                        draggable="false"
                                    />
                                    <button
                                        type="button"
                                        class="tl-card-remove"
                                        title="Убрать обратно в список"
                                        onclick={(e) => {
                                            e.stopPropagation();
                                            moveItem(item.id, "pool");
                                        }}
                                    >
                                        ×
                                    </button>
                                </div>
                            {/if}
                        {/each}
                    </div>

                    <div class="tl-row-controls flex-column">
                        <button
                            type="button"
                            class="tl-ctrl-btn"
                            title="Настроить тир (имя, цвет, очистка, удаление)"
                            onclick={() => (editingTierId = editingTierId === tier.id ? null : tier.id)}
                        >
                            ⚙
                        </button>
                        <button
                            type="button"
                            class="tl-ctrl-btn"
                            title="Поднять тир выше"
                            disabled={idx === 0}
                            onclick={() => moveTierRow(idx, -1)}
                        >
                            ▲
                        </button>
                        <button
                            type="button"
                            class="tl-ctrl-btn"
                            title="Опустить тир ниже"
                            disabled={idx === tiers.length - 1}
                            onclick={() => moveTierRow(idx, 1)}
                        >
                            ▼
                        </button>
                    </div>
                </div>

                {#if editingTierId === tier.id}
                    <div class="tl-tier-settings flex-row">
                        <span class="tl-ts-label">Цвет:</span>
                        <div class="tl-colors flex-row">
                            {#each COLOR_PRESETS as c}
                                <button
                                    type="button"
                                    class="tl-color-dot"
                                    class:tl-color-active={tier.color === c}
                                    style="background: {c};"
                                    aria-label={c}
                                    onclick={() => updateTier(tier.id, { color: c })}
                                ></button>
                            {/each}
                        </div>
                        <button type="button" class="tl-btn" onclick={() => clearTier(tier.id)}>
                            Очистить ряд
                        </button>
                        {#if tiers.length > 1}
                            <button type="button" class="tl-btn tl-btn-danger" onclick={() => deleteTier(tier.id)}>
                                Удалить тир
                            </button>
                        {/if}
                    </div>
                {/if}
            {/each}
        </div>

        <div class="tl-pool-header flex-row">
            <span class="tl-pool-title">
                Не распределено: <b>{poolItems.length}</b> / {visibleCount}
            </span>
            <div class="tl-pool-right flex-row">
                {#if hiddenItems.length > 0}
                    <button
                        type="button"
                        class="tl-btn"
                        onclick={() => (showHiddenPanel = !showHiddenPanel)}
                    >
                        {showHiddenPanel ? "Скрыть удалённые" : `Удалённые (${hiddenItems.length})`}
                    </button>
                {/if}
                <input
                    type="search"
                    class="tl-pool-search"
                    placeholder="Поиск по списку..."
                    bind:value={poolSearch}
                />
            </div>
        </div>

        {#if showHiddenPanel && hiddenItems.length > 0}
            <div class="tl-hidden-panel flex-column">
                <div class="tl-hidden-head flex-row">
                    <span>Удалённые из тир-листа ({hiddenItems.length})</span>
                    <button type="button" class="tl-btn" onclick={restoreAllHidden}>
                        Вернуть все
                    </button>
                </div>
                <div class="tl-hidden-list flex-row">
                    {#each hiddenItems as hItem (hItem.id)}
                        <div class="tl-hidden-chip flex-row">
                            <span class="tl-hidden-name">{hItem.title}</span>
                            <button
                                type="button"
                                class="tl-hidden-restore"
                                title="Вернуть в список"
                                onclick={() => restoreHiddenItem(hItem.id)}
                            >
                                Вернуть
                            </button>
                        </div>
                    {/each}
                </div>
            </div>
        {/if}

        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
            class="tl-pool"
            class:tl-row-dragover={dragActive && dragOverTier === "pool"}
            data-tier-id="pool"
        >
            {#if loading}
                <div class="tl-pool-empty">Загружаю избранные и просмотренные аниме...</div>
            {:else if allIds.length === 0}
                <div class="tl-pool-empty">
                    В выбранном списке пока нет аниме. Добавьте релизы в «Избранное» или «Просмотрено»!
                </div>
            {:else if poolItems.length === 0}
                <div class="tl-pool-empty">
                    {poolSearch ? "По запросу ничего не найдено." : "🎉 Все аниме распределены по тирам!"}
                </div>
            {:else}
                {#each poolItems as item (item.id)}
                    <div
                        class="tl-card"
                        class:tl-card-dragging={dragActive && dragItemId === item.id}
                        data-tier-id="pool"
                        data-item-id={item.id}
                        title={item.title}
                        onpointerdown={(e) => onCardPointerDown(e, item.id, "pool")}
                        oncontextmenu={(e) => openQuickMenu(e, item.id)}
                    >
                        <img
                            src={item.image || "./assets/images/no_image.jpg"}
                            alt={item.title}
                            loading="lazy"
                            decoding="async"
                            draggable="false"
                        />
                        <button
                            type="button"
                            class="tl-card-remove tl-card-delete"
                            title="Удалить из тир-листа"
                            onclick={(e) => {
                                e.stopPropagation();
                                hideItem(item.id);
                            }}
                        >
                            ×
                        </button>
                        <span class="tl-card-caption">{item.title}</span>
                    </div>
                {/each}
            {/if}
        </div>
    </div>

    {#if dragActive && dragGhostItem}
        <div
            class="tl-drag-ghost"
            style="left: {dragClientX}px; top: {dragClientY}px;"
        >
            <img
                src={dragGhostItem.image || "./assets/images/no_image.jpg"}
                alt=""
                draggable="false"
            />
        </div>
    {/if}

    {#if quickMenu}
        {@const qItem = itemsById.get(quickMenu.id)}
        <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
        <div
            class="tl-quick-menu flex-column"
            style="left: {quickMenu.x}px; top: {quickMenu.y}px;"
            onclick={(e) => e.stopPropagation()}
        >
            <span class="tl-qm-title">{qItem?.title || ""}</span>
            <div class="tl-qm-tiers flex-row">
                {#each tiers as t (t.id)}
                    <button
                        type="button"
                        class="tl-qm-tier-btn"
                        style="background: {t.color};"
                        onclick={() => {
                            moveItem(quickMenu.id, t.id);
                            quickMenu = null;
                        }}
                    >
                        {t.label}
                    </button>
                {/each}
            </div>
            <button
                type="button"
                class="tl-qm-action"
                onclick={() => {
                    moveItem(quickMenu.id, "pool");
                    quickMenu = null;
                }}
            >
                Убрать из тиров
            </button>
            <button
                type="button"
                class="tl-qm-action tl-qm-danger"
                onclick={() => {
                    const id = quickMenu.id;
                    quickMenu = null;
                    hideItem(id);
                }}
            >
                Удалить из тир-листа
            </button>
            <button
                type="button"
                class="tl-qm-action"
                onclick={() => {
                    const id = quickMenu.id;
                    quickMenu = null;
                    window.updateViewportComponent(8, { id });
                }}
            >
                Открыть страницу релиза
            </button>
        </div>
    {/if}
{/if}

<style>
    .tl-page {
        padding: 18px 22px 44px;
        gap: 12px;
        color: var(--main-text-color);
        box-sizing: border-box;
    }

    .tl-topbar {
        flex-wrap: wrap;
        gap: 10px;
        align-items: center;
        justify-content: space-between;
    }

    .tl-title-input {
        min-width: 220px;
        flex: 1;
        max-width: 340px;
        height: 36px;
        border-radius: 10px;
        border: 1px solid var(--alt-gray-background-color, #2c2828);
        background: var(--alt-background-color);
        color: var(--main-text-color);
        padding: 0 12px;
        font-size: 16px;
        font-weight: 700;
        box-sizing: border-box;
    }

    .tl-source-pills,
    .tl-actions {
        gap: 6px;
        flex-wrap: wrap;
        align-items: center;
    }

    .tl-pill,
    .tl-btn {
        height: 34px;
        padding: 0 12px;
        border-radius: 9px;
        background: var(--alt-background-color);
        border: 1px solid var(--alt-gray-background-color, #2c2828);
        color: var(--main-text-color);
        font-size: 12.5px;
        font-weight: 600;
    }

    .tl-pill:hover,
    .tl-btn:hover:not(:disabled) {
        background: var(--select-button-color);
    }

    .tl-pill-active,
    .tl-btn-primary {
        background: var(--slider-button-active-color, #cc2e56);
        border-color: transparent;
        color: #fff;
    }

    .tl-btn-primary:hover:not(:disabled) {
        filter: brightness(1.08);
        background: var(--slider-button-active-color, #cc2e56);
    }

    .tl-btn-danger {
        background: rgba(190, 20, 20, 0.25);
        color: #ff9c9c;
        border-color: rgba(190, 20, 20, 0.4);
    }

    .tl-btn:disabled {
        opacity: 0.5;
        cursor: default;
    }

    .tl-hint {
        font-size: 12px;
        color: var(--third-text-color);
    }

    .tl-toast {
        align-items: center;
        gap: 10px;
        background: rgba(82, 182, 40, 0.2);
        border: 1px solid rgba(82, 182, 40, 0.4);
        color: #a6f28a;
        padding: 8px 12px;
        border-radius: 10px;
        font-size: 13px;
        font-weight: 600;
        width: fit-content;
    }

    .tl-toast-btn {
        background: #52b628;
        color: #fff;
        border-radius: 7px;
        padding: 4px 10px;
        font-size: 12px;
        font-weight: 700;
    }

    .tl-error {
        background: rgba(190, 20, 20, 0.2);
        color: #ff9c9c;
        padding: 8px 12px;
        border-radius: 10px;
        font-size: 13px;
    }

    .tl-board {
        gap: 4px;
        background: #0d0d10;
        border: 1px solid var(--alt-gray-background-color, #2c2828);
        border-radius: 12px;
        padding: 6px;
    }

    .tl-row {
        min-height: 112px;
        background: #17171c;
        border-radius: 6px;
        overflow: hidden;
        align-items: stretch;
        border: 2px solid transparent;
    }

    .tl-row-dragover {
        border-color: var(--slider-button-active-color, #cc2e56) !important;
        box-shadow: inset 0 0 0 1px rgba(204, 46, 86, 0.35);
    }

    .tl-label-cell {
        width: 104px;
        min-width: 104px;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 6px;
        box-sizing: border-box;
        text-align: center;
    }

    .tl-label-text {
        color: #161616;
        font-size: 28px;
        font-weight: 800;
        line-height: 1.1;
        word-break: break-word;
        cursor: text;
    }

    .tl-label-small {
        font-size: 15px;
    }

    .tl-label-edit {
        width: 100%;
        height: 36px;
        border-radius: 6px;
        border: 1px solid rgba(0, 0, 0, 0.3);
        background: rgba(255, 255, 255, 0.85);
        color: #111;
        text-align: center;
        font-size: 14px;
        font-weight: 700;
        padding: 0 4px;
        box-sizing: border-box;
    }

    .tl-items {
        flex: 1;
        min-width: 0;
        flex-wrap: wrap;
        gap: 6px;
        padding: 6px;
        align-content: flex-start;
    }

    .tl-row-controls {
        width: 34px;
        min-width: 34px;
        background: #111116;
        justify-content: center;
        align-items: center;
        gap: 4px;
        padding: 4px 0;
    }

    .tl-ctrl-btn {
        width: 24px;
        height: 24px;
        border-radius: 5px;
        font-size: 12px;
        color: #c8c4be;
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .tl-ctrl-btn:hover:not(:disabled) {
        background: rgba(255, 255, 255, 0.14);
        color: #fff;
    }

    .tl-ctrl-btn:disabled {
        opacity: 0.25;
        cursor: default;
    }

    .tl-tier-settings {
        background: var(--alt-background-color);
        border-radius: 8px;
        padding: 8px 12px;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
        margin-bottom: 4px;
    }

    .tl-ts-label {
        font-size: 12.5px;
        color: var(--secondary-text-color);
        font-weight: 600;
    }

    .tl-colors {
        gap: 6px;
        align-items: center;
    }

    .tl-color-dot {
        width: 22px;
        height: 22px;
        border-radius: 50%;
        border: 2px solid transparent;
    }

    .tl-color-active {
        border-color: #fff;
        transform: scale(1.15);
    }

    .tl-pool-header {
        margin-top: 8px;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
    }

    .tl-pool-title {
        font-size: 14px;
        color: var(--secondary-text-color);
    }

    .tl-pool-search {
        width: 240px;
        height: 32px;
        border-radius: 9px;
        border: 1px solid var(--alt-gray-background-color, #2c2828);
        background: var(--alt-background-color);
        color: var(--main-text-color);
        padding: 0 10px;
        font-size: 12.5px;
        box-sizing: border-box;
    }

    .tl-pool {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        min-height: 126px;
        padding: 10px;
        border-radius: 12px;
        background: var(--alt-background-color);
        border: 2px dashed var(--alt-gray-background-color, #2c2828);
    }

    .tl-pool-empty {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--third-text-color);
        font-size: 13.5px;
        padding: 20px;
        text-align: center;
    }

    .tl-card {
        width: 74px;
        height: 104px;
        border-radius: 8px;
        overflow: hidden;
        position: relative;
        cursor: grab;
        flex-shrink: 0;
        background: #23232b;
        border: 2px solid transparent;
        transition: transform 0.1s;
    }

    .tl-card:active {
        cursor: grabbing;
    }

    .tl-card:hover {
        transform: scale(1.04);
        z-index: 2;
    }

    .tl-card-dragging {
        opacity: 0.35;
        transform: scale(0.96);
    }

    .tl-drag-ghost {
        position: fixed;
        z-index: 9999;
        width: 78px;
        height: 110px;
        border-radius: 10px;
        overflow: hidden;
        pointer-events: none;
        transform: translate(-50%, -50%) scale(1.06);
        box-shadow: 0 14px 36px rgba(0, 0, 0, 0.72), 0 0 0 2px rgba(var(--accent-rgb, 255, 58, 108), 0.75);
        opacity: 0.94;
        background: #23232b;
    }

    .tl-drag-ghost img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
    }

    :global(body.tl-dragging-body),
    :global(body.tl-dragging-body *) {
        cursor: grabbing !important;
        user-select: none !important;
    }

    .tl-card-drop-before {
        border-left: 3px solid var(--slider-button-active-color, #cc2e56);
    }

    .tl-card img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
    }

    .tl-card-caption {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        padding: 2px 3px;
        background: linear-gradient(transparent, rgba(0, 0, 0, 0.88));
        color: #fff;
        font-size: 9px;
        line-height: 1.15;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        opacity: 0;
        transition: opacity 0.12s;
        pointer-events: none;
    }

    .tl-card:hover .tl-card-caption {
        opacity: 1;
    }

    .tl-card-remove {
        position: absolute;
        top: 2px;
        right: 2px;
        width: 18px;
        height: 18px;
        border-radius: 50%;
        background: rgba(0, 0, 0, 0.78);
        color: #fff;
        font-size: 13px;
        line-height: 1;
        display: flex;
        align-items: center;
        justify-content: center;
        opacity: 0;
        transition: opacity 0.12s;
    }

    .tl-card:hover .tl-card-remove {
        opacity: 1;
    }

    .tl-card-remove:hover {
        background: rgba(0, 0, 0, 0.92);
    }

    .tl-card-delete:hover {
        background: rgba(210, 42, 62, 0.95);
    }

    .tl-pool-right {
        gap: 8px;
        align-items: center;
        flex-wrap: wrap;
    }

    .tl-hidden-panel {
        gap: 8px;
        padding: 10px 12px;
        border-radius: 12px;
        background: var(--alt-background-color);
        border: 1px solid rgba(255, 255, 255, 0.09);
    }

    .tl-hidden-head {
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        font-size: 13px;
        font-weight: 600;
        color: var(--secondary-text-color);
    }

    .tl-hidden-list {
        gap: 6px;
        flex-wrap: wrap;
    }

    .tl-hidden-chip {
        align-items: center;
        gap: 8px;
        padding: 4px 6px 4px 10px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.06);
        border: 1px solid rgba(255, 255, 255, 0.08);
        font-size: 12px;
    }

    .tl-hidden-name {
        max-width: 220px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .tl-hidden-restore {
        padding: 2px 8px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.12);
        color: #fff;
        font-size: 11px;
        font-weight: 600;
    }

    .tl-hidden-restore:hover {
        background: rgba(var(--accent-rgb, 255, 58, 108), 0.75);
    }

    .tl-qm-danger {
        color: #ff9c9c;
        background: rgba(190, 20, 20, 0.22);
    }

    .tl-qm-danger:hover {
        background: rgba(210, 42, 62, 0.38);
    }

    .tl-quick-menu {
        position: fixed;
        z-index: 90;
        width: 200px;
        background: #17171d;
        border: 1px solid rgba(255, 255, 255, 0.15);
        border-radius: 12px;
        padding: 10px;
        gap: 6px;
        box-shadow: 0 12px 30px rgba(0, 0, 0, 0.55);
    }

    .tl-qm-title {
        font-size: 12px;
        font-weight: 700;
        color: #fff;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .tl-qm-tiers {
        flex-wrap: wrap;
        gap: 4px;
    }

    .tl-qm-tier-btn {
        min-width: 30px;
        height: 26px;
        padding: 0 7px;
        border-radius: 6px;
        color: #111;
        font-size: 11.5px;
        font-weight: 800;
    }

    .tl-qm-action {
        height: 28px;
        border-radius: 7px;
        background: rgba(255, 255, 255, 0.08);
        color: #eae7e2;
        font-size: 12px;
        font-weight: 600;
        text-align: left;
        padding: 0 8px;
    }

    .tl-qm-action:hover {
        background: rgba(255, 255, 255, 0.16);
    }
</style>
