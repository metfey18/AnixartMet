<script context="module">
    let lottiePromise = null;
    const jsonCache = new Map();
    const observedCallbacks = new WeakMap();
    let sharedObserver = null;

    function loadLottieEngine() {
        if (!lottiePromise) {
            lottiePromise = import("lottie-web/build/player/lottie_light.min.js").then(
                (m) => m.default || m
            );
        }
        return lottiePromise;
    }

    async function fetchAnimationJson(url) {
        if (jsonCache.has(url)) return jsonCache.get(url);
        const promise = fetch(url)
            .then((r) => {
                if (!r.ok) throw new Error(`HTTP ${r.status}`);
                return r.json();
            })
            .then((data) => {
                if (jsonCache.size > 60) {
                    const firstKey = jsonCache.keys().next().value;
                    jsonCache.delete(firstKey);
                }
                jsonCache.set(url, data);
                return data;
            })
            .catch((err) => {
                jsonCache.delete(url);
                throw err;
            });
        jsonCache.set(url, promise);
        return promise;
    }

    function observeVisibility(el, cb) {
        if (typeof IntersectionObserver === "undefined") {
            cb(true);
            return () => {};
        }
        if (!sharedObserver) {
            sharedObserver = new IntersectionObserver(
                (entries) => {
                    for (const entry of entries) {
                        const fn = observedCallbacks.get(entry.target);
                        if (fn) fn(entry.isIntersecting);
                    }
                },
                { rootMargin: "80px" }
            );
        }
        observedCallbacks.set(el, cb);
        sharedObserver.observe(el);
        return () => {
            observedCallbacks.delete(el);
            sharedObserver?.unobserve(el);
        };
    }
</script>

<script>
    import { onMount, onDestroy } from "svelte";

    export let path = "";
    export let src = "";
    export let autoplay = true;
    export let loop = true;
    export let speed = 1;
    export let width = undefined;
    export let height = undefined;

    let boxEl = null;
    let anim = null;
    let unobserve = null;
    let isVisible = false;
    let mounted = false;
    let loadSeq = 0;

    $: url = path || src || "";
    $: shouldAutoplay = autoplay === true || autoplay === "true";
    $: styleStr = [
        width ? `width:${typeof width === "number" || /^\d+$/.test(String(width)) ? `${width}px` : width}` : "width:100%",
        height ? `height:${typeof height === "number" || /^\d+$/.test(String(height)) ? `${height}px` : height}` : "height:100%",
    ].join(";");

    async function setupAnimation(targetUrl) {
        const seq = ++loadSeq;
        if (anim) {
            try { anim.destroy(); } catch {}
            anim = null;
        }
        if (!mounted || !boxEl || !targetUrl || !isVisible) return;

        try {
            const [lottie, rawData] = await Promise.all([
                loadLottieEngine(),
                fetchAnimationJson(targetUrl),
            ]);
            if (!mounted || seq !== loadSeq || !boxEl) return;

            // Clone cached JSON because lottie-web mutates animationData in place
            if (!isVisible) return;
            const animationData = typeof structuredClone === "function"
                ? structuredClone(rawData)
                : JSON.parse(JSON.stringify(rawData));

            anim = lottie.loadAnimation({
                container: boxEl,
                renderer: "svg",
                loop: Boolean(loop),
                autoplay: shouldAutoplay && isVisible,
                animationData,
            });
            if (speed !== 1) anim.setSpeed(Number(speed) || 1);
        } catch {
            // ignore broken remote badge json
        }
    }

    $: if (mounted && url) {
        setupAnimation(url);
    }

    onMount(() => {
        mounted = true;
        if (boxEl) {
            unobserve = observeVisibility(boxEl, (visible) => {
                isVisible = visible;
                if (!shouldAutoplay) return;
                if (visible && !anim && url) {
                    setupAnimation(url);
                    return;
                }
                if (!anim) return;
                if (visible) anim.play();
                else anim.pause();
            });
        }
        if (url && isVisible) setupAnimation(url);
    });

    onDestroy(() => {
        mounted = false;
        loadSeq++;
        unobserve?.();
        if (anim) {
            try { anim.destroy(); } catch {}
            anim = null;
        }
    });
</script>

<div class="lazy-lottie" bind:this={boxEl} style={styleStr}></div>

<style>
    .lazy-lottie {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
    }
</style>
