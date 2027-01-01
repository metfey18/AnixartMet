<script>
    export let size;
    export let posterInfo;
    export let shadow = false;
    export let borderRadius = 20;
    export let posterStyle = 0;
    export let zIndex = 0;

    let isLoading = true;
    const snowGradId = `snowGrad-${Math.random().toString(36).slice(2, 9)}`;

    let posterStyles = [
        { color: "", text: "", borderEnabled: false },
        {
            color: "--watching-color",
            shadowColor: "--watching-shadow-color",
            text: "Смотрю",
            borderEnabled: true,
        },
        {
            color: "--plan-color",
            shadowColor: "--plan-shadow-color",
            text: "В планах",
            borderEnabled: true,
        },
        {
            color: "--completed-color",
            shadowColor: "--completed-shadow-color",
            text: "Просмотрено",
            borderEnabled: true,
        },
        {
            color: "--hold-on-color",
            shadowColor: "--hold-on-shadow-color",
            text: "Отложено",
            borderEnabled: true,
        },
        {
            color: "--dropped-color",
            shadowColor: "--dropped-shadow-color",
            text: "Брошено",
            borderEnabled: true,
        },
    ];

    $: style = posterStyles[posterStyle] ?? posterStyles[0];
    $: showSnow = Boolean(size?.width >= 80);
</script>

<div
    class="anime-poster"
    style="
--width: {size.width != null ? `calc(${size.width}px * var(--poster-scale, 1))` : 'auto'}; 
--height: {size.height != null ? `calc(${size.height}px * var(--poster-scale, 1))` : 'auto'}; 
--border-radius: calc({borderRadius}px * var(--poster-scale, 1)); 
--shadow-color: var({style.shadowColor}); 
--color: var({style.color}, transparent); 
--border-enabled: {style.borderEnabled ? 'solid' : 'none'}; 
--z-index: {(style.borderEnabled ? -1 : 0) + zIndex}"
>
    {#if showSnow}
        <svg
            class="poster-snow-cap"
            viewBox="0 0 140 28"
            preserveAspectRatio="none"
            aria-hidden="true"
        >
            <path
                d="M0 16 C0 6, 8 0, 20 0 L120 0 C132 0, 140 6, 140 16 C135 20, 130 14, 124 18 C119 22, 113 13, 106 16 C98 19, 93 25, 86 20 C79 15, 72 19, 64 15 C57 12, 51 22, 43 18 C36 14, 30 19, 23 14 C16 10, 11 21, 5 18 C2 17, 0 17, 0 16 Z"
                fill="url(#{snowGradId})"
            />
            <path
                d="M2 14 C8 12, 14 7, 22 10 C29 13, 35 8, 44 12 C51 15, 57 9, 65 11 C73 13, 80 17, 88 13 C95 9, 101 12, 108 11 C116 9, 122 15, 130 12 C134 10, 137 12, 139 14"
                fill="none"
                stroke="rgba(255,255,255,0.92)"
                stroke-width="2"
                stroke-linecap="round"
            />
            <circle cx="18" cy="19" r="2.2" fill="rgba(240,248,255,0.92)" />
            <circle cx="89" cy="23" r="1.8" fill="rgba(235,245,255,0.88)" />
            <circle cx="122" cy="21" r="2.0" fill="rgba(240,248,255,0.90)" />
            <defs>
                <linearGradient id={snowGradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="#ffffff" />
                    <stop offset="68%" stop-color="#eef5ff" />
                    <stop offset="100%" stop-color="#d2e4f8" />
                </linearGradient>
            </defs>
        </svg>
    {/if}
    <div
        class="anime-poster-text"
        style:display={style.borderEnabled ? "flex" : "none"}
    >
        {style.text}
    </div>
    <div class="anime-poster-skeleton" class:hide={!isLoading}></div>
    <img
        class:anime-poster-shadow={shadow}
        width={size.width}
        height={size.height}
        loading="lazy"
        decoding="async"
        src={posterInfo.poster}
        alt={posterInfo.title}
        onload={() => (isLoading = false)}
        onerror={() => (isLoading = false)}
        style:opacity={isLoading ? 0 : 1}
    />
</div>

<style>
    .anime-poster img {
        display: block;
        width: var(--width);
        height: var(--height);
        border-radius: var(--border-radius);
        outline-color: var(--color);
        outline-style: var(--border-enabled);
        outline-width: calc(3px * var(--poster-scale, 1));
        object-fit: cover;
        image-rendering: -webkit-optimize-contrast;
        image-rendering: high-quality;
        backface-visibility: hidden;
        transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1),
                    box-shadow 0.28s ease;
    }

    .anime-poster:hover img {
        transform: scale(1.03);
    }

    .poster-snow-cap {
        position: absolute;
        top: calc(-5px * var(--poster-scale, 1));
        left: calc(-2px * var(--poster-scale, 1));
        width: calc(var(--width) + 4px * var(--poster-scale, 1));
        height: calc(24px * var(--poster-scale, 1));
        z-index: calc(var(--z-index) + 2);
        pointer-events: none;
        transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
    }

    .anime-poster:hover .poster-snow-cap {
        transform: translateY(calc(-2px * var(--poster-scale, 1))) scale(1.03);
    }

    .anime-poster-skeleton {
        outline-color: var(--color);
        outline-style: var(--border-enabled);
        outline-width: calc(3px * var(--poster-scale, 1));
        width: var(--width);
        height: var(--height);
        border-radius: var(--border-radius);
        background-color: var(--skeleton-background-color);
        position: absolute;
        z-index: calc(var(--z-index) - 1);
        animation: skeletonAnimation 3s ease-in-out 100ms infinite forwards;
    }

    .anime-poster {
        position: relative;
        min-width: var(--width);
        min-height: var(--height);
    }

    .anime-poster-text {
        position: absolute;
        bottom: calc(8px * var(--poster-scale, 1));
        left: calc(6px * var(--poster-scale, 1));
        right: calc(6px * var(--poster-scale, 1));
        z-index: calc(var(--z-index) + 1);
        justify-content: center;
        align-items: center;
        background-color: var(--color);
        height: calc(24px * var(--poster-scale, 1));
        border-radius: 999px;
        color: #ffffff;
        font-size: calc(12px * var(--poster-scale, 1));
        font-weight: 700;
        letter-spacing: 0.01em;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        padding: 0 calc(4px * var(--poster-scale, 1));
        text-shadow: 0 1px 2px rgba(0, 0, 0, 0.45);
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.36);
    }

    .anime-poster-shadow {
        -webkit-box-shadow: 4px 4px 8px 0px
            var(--shadow-color, rgba(34, 60, 80, 0.2));
        -moz-box-shadow: 4px 4px 8px 0px
            var(--shadow-color, rgba(34, 60, 80, 0.2));
        box-shadow: 4px 4px 8px 0px var(--shadow-color, rgba(34, 60, 80, 0.2));
    }
</style>
