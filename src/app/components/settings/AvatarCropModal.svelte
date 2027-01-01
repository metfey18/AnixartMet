<script>
    import { createEventDispatcher, onMount } from "svelte";

    export let src = "";
    export let busy = false;

    const dispatch = createEventDispatcher();
    const VIEW = 300;
    const OUT = 1024;

    let imgEl = null;
    let imgW = 0;
    let imgH = 0;
    let ready = false;

    let zoom = 1;
    let offsetX = 0;
    let offsetY = 0;
    let dragging = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let startOffsetX = 0;
    let startOffsetY = 0;

    function baseScale() {
        if (!imgW || !imgH) return 1;
        return Math.max(VIEW / imgW, VIEW / imgH);
    }

    function clampOffsets(x, y, z = zoom) {
        const s = baseScale() * z;
        const dw = imgW * s;
        const dh = imgH * s;
        const maxX = Math.max(0, (dw - VIEW) / 2);
        const maxY = Math.max(0, (dh - VIEW) / 2);
        return {
            x: Math.max(-maxX, Math.min(maxX, x)),
            y: Math.max(-maxY, Math.min(maxY, y)),
        };
    }

    function onImgLoad() {
        imgW = imgEl?.naturalWidth || 0;
        imgH = imgEl?.naturalHeight || 0;
        zoom = 1;
        offsetX = 0;
        offsetY = 0;
        ready = Boolean(imgW && imgH);
    }

    function setZoom(next) {
        const clampedZoom = Math.max(1, Math.min(4, Number(next) || 1));
        const ratio = clampedZoom / zoom;
        zoom = clampedZoom;
        const c = clampOffsets(offsetX * ratio, offsetY * ratio, zoom);
        offsetX = c.x;
        offsetY = c.y;
    }

    function onPointerDown(e) {
        if (!ready || busy) return;
        dragging = true;
        dragStartX = e.clientX;
        dragStartY = e.clientY;
        startOffsetX = offsetX;
        startOffsetY = offsetY;
        e.currentTarget.setPointerCapture?.(e.pointerId);
    }

    function onPointerMove(e) {
        if (!dragging) return;
        const c = clampOffsets(
            startOffsetX + (e.clientX - dragStartX),
            startOffsetY + (e.clientY - dragStartY),
        );
        offsetX = c.x;
        offsetY = c.y;
    }

    function onPointerUp() {
        dragging = false;
    }

    function onWheel(e) {
        e.preventDefault();
        if (!ready || busy) return;
        const delta = e.deltaY < 0 ? 0.12 : -0.12;
        setZoom(zoom + delta);
    }

    function resetCrop() {
        zoom = 1;
        offsetX = 0;
        offsetY = 0;
    }

    function confirmCrop() {
        if (!ready || !imgEl || busy) return;
        const canvas = document.createElement("canvas");
        canvas.width = OUT;
        canvas.height = OUT;
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";

        const s = baseScale() * zoom;
        const dw = imgW * s;
        const dh = imgH * s;
        const left = VIEW / 2 - dw / 2 + offsetX;
        const top = VIEW / 2 - dh / 2 + offsetY;
        const factor = OUT / VIEW;

        ctx.fillStyle = "#111115";
        ctx.fillRect(0, 0, OUT, OUT);
        ctx.drawImage(imgEl, left * factor, top * factor, dw * factor, dh * factor);

        const dataUrl = canvas.toDataURL("image/jpeg", 0.98);
        dispatch("confirm", { dataUrl });
    }

    function onKeyDown(e) {
        if (e.key === "Escape" && !busy) {
            dispatch("cancel");
        }
    }

    onMount(() => {
        if (imgEl?.complete && imgEl.naturalWidth) {
            onImgLoad();
        }
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    });

    $: currentBaseScale = imgW && imgH ? Math.max(VIEW / imgW, VIEW / imgH) : 1;
    $: renderScale = currentBaseScale * zoom;
    $: renderW = imgW * renderScale;
    $: renderH = imgH * renderScale;
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="crop-backdrop" onclick={() => !busy && dispatch("cancel")}>
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <div class="crop-modal flex-column" onclick={(e) => e.stopPropagation()}>
        <div class="crop-header flex-row">
            <span class="crop-title">Обрезка аватарки (1:1)</span>
            <button
                type="button"
                class="crop-close"
                disabled={busy}
                aria-label="Закрыть"
                onclick={() => dispatch("cancel")}
            >
                ✕
            </button>
        </div>

        <div
            class="crop-stage"
            style="width: {VIEW}px; height: {VIEW}px;"
            onpointerdown={onPointerDown}
            onpointermove={onPointerMove}
            onpointerup={onPointerUp}
            onpointercancel={onPointerUp}
            onwheel={onWheel}
        >
            <img
                bind:this={imgEl}
                {src}
                alt="Предпросмотр"
                draggable="false"
                onload={onImgLoad}
                style="
                    width: {renderW}px;
                    height: {renderH}px;
                    opacity: {ready ? 1 : 0};
                    transform: translate(-50%, -50%) translate({offsetX}px, {offsetY}px);
                "
            />
            <div class="crop-circle-mask" aria-hidden="true"></div>
        </div>

        <div class="crop-hint">Перетаскивай картинку мышкой, масштаб — колёсиком или ползунком</div>

        <div class="crop-zoom-row flex-row">
            <span>−</span>
            <input
                type="range"
                min="1"
                max="4"
                step="0.01"
                value={zoom}
                oninput={(e) => setZoom(e.currentTarget.value)}
            />
            <span>+</span>
            <button type="button" class="crop-reset-btn" onclick={resetCrop} disabled={busy}>
                Сброс
            </button>
        </div>

        <div class="crop-actions flex-row">
            <button
                type="button"
                class="crop-btn"
                disabled={busy}
                onclick={() => dispatch("cancel")}
            >
                Отмена
            </button>
            <button
                type="button"
                class="crop-btn crop-btn-primary"
                disabled={!ready || busy}
                onclick={confirmCrop}
            >
                {busy ? "Загружаю..." : "Сохранить аватарку"}
            </button>
        </div>
    </div>
</div>

<style>
    .crop-backdrop {
        position: fixed;
        inset: 0;
        z-index: 9990;
        background: rgba(8, 8, 12, 0.78);
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .crop-modal {
        background: #1a1a22;
        border: 1px solid rgba(255, 255, 255, 0.14);
        border-radius: 18px;
        padding: 18px 22px;
        gap: 12px;
        align-items: center;
        box-shadow: 0 20px 56px rgba(0, 0, 0, 0.6);
        color: #f4f2ee;
    }

    .crop-header {
        width: 100%;
        justify-content: space-between;
        align-items: center;
    }

    .crop-title {
        font-size: 16px;
        font-weight: 700;
    }

    .crop-close {
        width: 28px;
        height: 28px;
        border-radius: 8px;
        border: none;
        background: rgba(255, 255, 255, 0.08);
        color: #f4f2ee;
        cursor: pointer;
    }

    .crop-close:hover {
        background: rgba(255, 255, 255, 0.16);
    }

    .crop-stage {
        position: relative;
        overflow: hidden;
        border-radius: 12px;
        background: #0d0d12;
        cursor: grab;
        touch-action: none;
        user-select: none;
    }

    .crop-stage:active {
        cursor: grabbing;
    }

    .crop-stage img {
        position: absolute;
        left: 50%;
        top: 50%;
        max-width: none;
        max-height: none;
        pointer-events: none;
    }

    .crop-circle-mask {
        position: absolute;
        inset: 0;
        border-radius: 50%;
        box-shadow: 0 0 0 999px rgba(0, 0, 0, 0.56);
        border: 2px solid rgba(255, 255, 255, 0.85);
        pointer-events: none;
    }

    .crop-hint {
        font-size: 12px;
        color: rgba(244, 242, 238, 0.68);
        text-align: center;
    }

    .crop-zoom-row {
        width: 100%;
        align-items: center;
        gap: 10px;
        font-size: 15px;
        font-weight: 700;
    }

    .crop-zoom-row input[type="range"] {
        flex: 1;
        accent-color: var(--accent-deep);
    }

    .crop-reset-btn {
        padding: 4px 10px;
        border-radius: 7px;
        border: 1px solid rgba(255, 255, 255, 0.14);
        background: rgba(255, 255, 255, 0.06);
        color: #f4f2ee;
        font-size: 12px;
        cursor: pointer;
    }

    .crop-actions {
        width: 100%;
        justify-content: flex-end;
        gap: 10px;
        margin-top: 2px;
    }

    .crop-btn {
        padding: 8px 18px;
        border-radius: 10px;
        border: 1px solid rgba(255, 255, 255, 0.14);
        background: rgba(255, 255, 255, 0.08);
        color: #f4f2ee;
        font-size: 13.5px;
        font-weight: 600;
        cursor: pointer;
    }

    .crop-btn:disabled {
        opacity: 0.55;
        cursor: wait;
    }

    .crop-btn-primary {
        background: var(--accent-deep);
        border-color: transparent;
        color: #fff;
    }

    .crop-btn-primary:hover:not(:disabled) {
        background: var(--accent-hover);
    }
</style>
