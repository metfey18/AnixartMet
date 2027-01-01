<script>
    export let frameId = "none";
    const uid = `avf-${Math.random().toString(36).slice(2, 8)}`;
</script>

{#if frameId && frameId !== "none"}
    <div class="avf-wrap avf-{frameId}" aria-hidden="true">
        {#if frameId !== "cat_ears" && frameId !== "shark_maid"}
            <div class="avf-ring"></div>
        {/if}

        {#if frameId === "cat_ears"}
            <svg class="avf-cat-svg" viewBox="-22 -22 144 144" fill="none">
                <defs>
                    <mask id="{uid}-ear-mask" maskUnits="userSpaceOnUse" x="-22" y="-22" width="144" height="144">
                        <rect x="-22" y="-22" width="144" height="144" fill="white" />
                        <circle cx="50" cy="50" r="49.2" fill="black" />
                    </mask>
                    <linearGradient id="{uid}-ear-fur" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="#fffbfe" />
                        <stop offset="65%" stop-color="#fbf3f8" />
                        <stop offset="100%" stop-color="#efe3f5" />
                    </linearGradient>
                    <linearGradient id="{uid}-ear-inner" x1="0.85" y1="0.1" x2="0.1" y2="0.95">
                        <stop offset="0%" stop-color="#9e82e0" />
                        <stop offset="48%" stop-color="#b49bed" />
                        <stop offset="100%" stop-color="#d5c5fb" />
                    </linearGradient>
                    <filter id="{uid}-sparkle-glow" x="-60%" y="-60%" width="220%" height="220%">
                        <feGaussianBlur stdDeviation="1.5" result="blur" />
                        <feMerge>
                            <feMergeNode in="blur" />
                            <feMergeNode in="SourceGraphic" />
                        </feMerge>
                    </filter>
                </defs>

                <!-- Fluffy white cat ears masked cleanly behind the circular avatar rim -->
                <g mask="url(#{uid}-ear-mask)">
                    <!-- Left ear -->
                    <g>
                        <path
                            d="M 38.2 5.0 C 30.8 -1.2 18.8 -7.4 10.6 -4.6 C 2.9 -1.9 0.5 7.4 2.1 19.2 C -0.4 20.1 -2.8 21.3 -2.0 23.0 C -1.3 24.3 0.9 24.1 2.7 23.7 C 0.1 25.2 -1.9 26.8 -1.0 28.5 C 0.0 30.1 2.6 29.6 4.7 28.6 L 8.2 34.5 L 39.8 9.2 Z"
                            fill="url(#{uid}-ear-fur)"
                            stroke="#9c7ab5"
                            stroke-width="1.65"
                            stroke-linejoin="round"
                            stroke-linecap="round"
                        />
                        <path
                            d="M 30.6 9.0 C 25.4 4.2 17.5 -0.4 12.6 1.7 C 9.2 3.1 7.9 7.6 8.8 11.7 C 7.2 13.0 7.3 15.6 9.3 16.9 C 7.5 18.5 7.6 21.2 9.8 22.3 C 8.4 24.1 9.0 26.5 11.5 27.6 L 16.2 30.4 L 32.8 11.8 Z"
                            fill="url(#{uid}-ear-inner)"
                            stroke="#8f72cc"
                            stroke-width="0.9"
                            stroke-opacity="0.78"
                            stroke-linejoin="round"
                        />
                    </g>

                    <!-- Right ear (exact horizontal mirror) -->
                    <g transform="translate(100, 0) scale(-1, 1)">
                        <path
                            d="M 38.2 5.0 C 30.8 -1.2 18.8 -7.4 10.6 -4.6 C 2.9 -1.9 0.5 7.4 2.1 19.2 C -0.4 20.1 -2.8 21.3 -2.0 23.0 C -1.3 24.3 0.9 24.1 2.7 23.7 C 0.1 25.2 -1.9 26.8 -1.0 28.5 C 0.0 30.1 2.6 29.6 4.7 28.6 L 8.2 34.5 L 39.8 9.2 Z"
                            fill="url(#{uid}-ear-fur)"
                            stroke="#9c7ab5"
                            stroke-width="1.65"
                            stroke-linejoin="round"
                            stroke-linecap="round"
                        />
                        <path
                            d="M 30.6 9.0 C 25.4 4.2 17.5 -0.4 12.6 1.7 C 9.2 3.1 7.9 7.6 8.8 11.7 C 7.2 13.0 7.3 15.6 9.3 16.9 C 7.5 18.5 7.6 21.2 9.8 22.3 C 8.4 24.1 9.0 26.5 11.5 27.6 L 16.2 30.4 L 32.8 11.8 Z"
                            fill="url(#{uid}-ear-inner)"
                            stroke="#8f72cc"
                            stroke-width="0.9"
                            stroke-opacity="0.78"
                            stroke-linejoin="round"
                        />
                    </g>
                </g>

                <!-- Left anime cheek blush (/////) -->
                <g stroke="#3f52e2" stroke-width="1.05" stroke-linecap="round" opacity="0.88">
                    <line x1="17.8" y1="45.6" x2="15.5" y2="49.7" />
                    <line x1="20.7" y1="44.4" x2="17.5" y2="50.7" />
                    <line x1="23.6" y1="43.8" x2="19.9" y2="51.4" />
                    <line x1="26.5" y1="44.2" x2="22.8" y2="51.2" />
                    <line x1="29.0" y1="45.5" x2="26.1" y2="50.8" />
                </g>

                <!-- Right anime cheek blush (\\\\\) -->
                <g transform="translate(100, 0) scale(-1, 1)" stroke="#3f52e2" stroke-width="1.05" stroke-linecap="round" opacity="0.88">
                    <line x1="17.8" y1="45.6" x2="15.5" y2="49.7" />
                    <line x1="20.7" y1="44.4" x2="17.5" y2="50.7" />
                    <line x1="23.6" y1="43.8" x2="19.9" y2="51.4" />
                    <line x1="26.5" y1="44.2" x2="22.8" y2="51.2" />
                    <line x1="29.0" y1="45.5" x2="26.1" y2="50.8" />
                </g>

                <!-- Left black whiskers (bold rounded tapered silhouettes) -->
                <g fill="#08080c">
                    <path d="M 12.2 43.2 C 4.4 39.7 -4.6 38.4 -11.5 39.8 C -13.0 40.1 -13.1 42.1 -11.5 42.3 C -4.9 41.3 3.2 42.6 11.4 45.6 C 13.2 46.2 14.0 44.0 12.2 43.2 Z" />
                    <path d="M 11.6 47.9 C 3.4 47.0 -5.6 47.2 -13.2 48.7 C -14.8 49.0 -14.8 51.1 -13.0 51.3 C -5.6 49.9 3.0 49.7 11.2 50.3 C 13.2 50.5 13.5 48.1 11.6 47.9 Z" />
                    <path d="M 11.9 52.7 C 3.9 54.0 -4.8 57.1 -11.3 61.6 C -12.7 62.6 -11.7 64.5 -10.1 63.6 C -3.8 59.6 4.4 56.6 12.3 55.2 C 14.1 54.9 13.7 52.4 11.9 52.7 Z" />
                </g>

                <!-- Right black whiskers (exact horizontal mirror) -->
                <g transform="translate(100, 0) scale(-1, 1)" fill="#08080c">
                    <path d="M 12.2 43.2 C 4.4 39.7 -4.6 38.4 -11.5 39.8 C -13.0 40.1 -13.1 42.1 -11.5 42.3 C -4.9 41.3 3.2 42.6 11.4 45.6 C 13.2 46.2 14.0 44.0 12.2 43.2 Z" />
                    <path d="M 11.6 47.9 C 3.4 47.0 -5.6 47.2 -13.2 48.7 C -14.8 49.0 -14.8 51.1 -13.0 51.3 C -5.6 49.9 3.0 49.7 11.2 50.3 C 13.2 50.5 13.5 48.1 11.6 47.9 Z" />
                    <path d="M 11.9 52.7 C 3.9 54.0 -4.8 57.1 -11.3 61.6 C -12.7 62.6 -11.7 64.5 -10.1 63.6 C -3.8 59.6 4.4 56.6 12.3 55.2 C 14.1 54.9 13.7 52.4 11.9 52.7 Z" />
                </g>

                <!-- Subtle glowing purple 4-point sparkle at bottom-left -->
                <g class="avf-twinkle" filter="url(#{uid}-sparkle-glow)">
                    <path
                        d="M 21.5 83.6 Q 22.0 88.9 27.2 89.5 Q 22.0 90.1 21.5 95.4 Q 21.0 90.1 15.8 89.5 Q 21.0 88.9 21.5 83.6 Z"
                        fill="rgba(167, 139, 250, 0.22)"
                        stroke="#8b6ed6"
                        stroke-width="1.35"
                        stroke-linejoin="round"
                    />
                </g>
            </svg>
        {:else if frameId === "shark_maid"}
            <svg class="avf-shark-svg" viewBox="-26 -24 152 150" fill="none">
                <defs>
                    <linearGradient id="{uid}-frill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="#ffffff" />
                        <stop offset="72%" stop-color="#f2f3f8" />
                        <stop offset="100%" stop-color="#d7dbe6" />
                    </linearGradient>
                    <linearGradient id="{uid}-metal" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="#f2f3f7" />
                        <stop offset="52%" stop-color="#cfd1dc" />
                        <stop offset="100%" stop-color="#9ea2b2" />
                    </linearGradient>
                    <linearGradient id="{uid}-metal-dark" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="#e3e5ec" />
                        <stop offset="100%" stop-color="#9095a6" />
                    </linearGradient>
                    <linearGradient id="{uid}-tail" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stop-color="#3c404d" />
                        <stop offset="55%" stop-color="#22252e" />
                        <stop offset="100%" stop-color="#14161c" />
                    </linearGradient>
                    <linearGradient id="{uid}-gleam" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stop-color="#ffffff" stop-opacity="0" />
                        <stop offset="48%" stop-color="#ffffff" stop-opacity="0.88" />
                        <stop offset="100%" stop-color="#ff6b93" stop-opacity="0" />
                    </linearGradient>
                    <mask id="{uid}-tail-mask" maskUnits="userSpaceOnUse" x="-26" y="-24" width="152" height="150">
                        <rect x="-26" y="-24" width="152" height="150" fill="white" />
                        <circle cx="50" cy="50" r="49.2" fill="black" />
                    </mask>
                    <clipPath id="{uid}-upper-clip">
                        <path d="M 10 35 C 20 8 80 8 90 35 L 80 34 C 72 19 28 19 20 34 Z" />
                    </clipPath>
                </defs>

                <!-- Animated glossy shark tail peeking out behind bottom-right edge -->
                <g mask="url(#{uid}-tail-mask)">
                    <g class="avf-shark-tail">
                        <path
                            d="M 80 76 C 95 82 108 77 115 64 C 115 73 113 81 109 86 C 114 90 118 95 121 102 C 110 99 101 94 94 88 C 88 90 82 89 76 85 Z"
                            fill="url(#{uid}-tail)"
                            stroke="#0c0d11"
                            stroke-width="2.1"
                            stroke-linejoin="round"
                            stroke-linecap="round"
                        />
                        <!-- Sleek shark tail highlight + pink accent stripe -->
                        <path d="M 86 79 C 97 83 107 79 113 69" stroke="rgba(255,255,255,0.3)" stroke-width="1.4" stroke-linecap="round" />
                        <path d="M 100 80 L 104 88.5" stroke="#ff4d79" stroke-width="2.2" stroke-linecap="round" opacity="0.88" />
                    </g>
                </g>

                <!-- Crisp white frilled maid headband (matches Discord reference) -->
                <g class="avf-shark-headband">
                    <!-- Outer scalloped ruffle silhouette (taller & fluffier) -->
                    <path
                        d="M 1.0 42.5 C -2.0 27.5 4.8 14.0 14.5 7.5 C 18.0 -1.0 27.0 -6.5 36.2 -5.5 C 42.0 -12.8 58.0 -12.8 63.8 -5.5 C 73.0 -6.5 82.0 -1.0 85.5 7.5 C 95.2 14.0 102.0 27.5 99.0 42.5 C 95.0 30.0 87.5 18.5 76.2 11.2 C 61.5 2.0 38.5 2.0 23.8 11.2 C 12.5 18.5 5.0 30.0 1.0 42.5 Z"
                        fill="url(#{uid}-frill)"
                        stroke="#111217"
                        stroke-width="2.2"
                        stroke-linejoin="round"
                        stroke-linecap="round"
                    />
                    <!-- Pleat crease ink lines -->
                    <path d="M 14.5 7.5 L 22.8 16.5" stroke="#111217" stroke-width="1.65" stroke-linecap="round" />
                    <path d="M 36.2 -5.5 L 39.2 6.8" stroke="#111217" stroke-width="1.65" stroke-linecap="round" />
                    <path d="M 63.8 -5.5 L 60.8 6.8" stroke="#111217" stroke-width="1.65" stroke-linecap="round" />
                    <path d="M 85.5 7.5 L 77.2 16.5" stroke="#111217" stroke-width="1.65" stroke-linecap="round" />
                    <path d="M 4.5 26.0 L 14.0 27.2" stroke="#111217" stroke-width="1.45" stroke-linecap="round" />
                    <path d="M 95.5 26.0 L 86.0 27.2" stroke="#111217" stroke-width="1.45" stroke-linecap="round" />
                    <!-- Inner curved white lace band hugging top of avatar -->
                    <path
                        d="M 4.0 44.0 C 7.0 19.5 26.5 4.8 50.0 4.8 C 73.5 4.8 93.0 19.5 96.0 44.0 C 90.0 25.0 72.5 13.0 50.0 13.0 C 27.5 13.0 10.0 25.0 4.0 44.0 Z"
                        fill="#f7f8fc"
                        stroke="#111217"
                        stroke-width="1.9"
                        stroke-linejoin="round"
                    />
                    <!-- Tiny crimson-pink maid ribbon bow tucked cleanly on upper-left ruffle -->
                    <g transform="translate(11.5, 11.5) rotate(-36)">
                        <path d="M 0 0 C -4.2 -4.2 -7.4 -1 -6.2 2.2 C -5 5 -1 2 0 0 Z" fill="#ff4d79" stroke="#111217" stroke-width="1.2" />
                        <path d="M 0 0 C 4.2 -4.2 7.4 -1 6.2 2.2 C 5 5 1 2 0 0 Z" fill="#ff4d79" stroke="#111217" stroke-width="1.2" />
                        <circle cx="0" cy="0.4" r="1.5" fill="#ffd1dd" stroke="#111217" stroke-width="0.9" />
                    </g>
                </g>

                <!-- Upper metallic shark-tooth jaw crown (sleek curved canine hooks matching reference) -->
                <g class="avf-shark-upper">
                    <!-- Left sweeping shark hook crown -->
                    <path
                        d="M 10.5 34.5 Q 11.8 21.0 19.8 14.5 Q 24.5 10.6 31.8 9.0 Q 37.5 12.2 42.2 18.0 Q 34.8 19.2 31.5 29.8 Q 27.5 23.8 21.5 24.2 Q 16.5 29.0 14.2 36.2 Q 12.2 35.6 10.5 34.5 Z"
                        fill="url(#{uid}-metal)"
                        stroke="#111217"
                        stroke-width="2.0"
                        stroke-linejoin="round"
                        stroke-linecap="round"
                    />
                    <path d="M 20.8 18.0 Q 25.0 14.2 32.0 12.8" stroke="rgba(255,255,255,0.65)" stroke-width="1.2" stroke-linecap="round" />
                    <!-- Right sweeping shark hook crown (exact mirror) -->
                    <g transform="translate(100, 0) scale(-1, 1)">
                        <path
                            d="M 10.5 34.5 Q 11.8 21.0 19.8 14.5 Q 24.5 10.6 31.8 9.0 Q 37.5 12.2 42.2 18.0 Q 34.8 19.2 31.5 29.8 Q 27.5 23.8 21.5 24.2 Q 16.5 29.0 14.2 36.2 Q 12.2 35.6 10.5 34.5 Z"
                            fill="url(#{uid}-metal)"
                            stroke="#111217"
                            stroke-width="2.0"
                            stroke-linejoin="round"
                            stroke-linecap="round"
                        />
                        <path d="M 20.8 18.0 Q 25.0 14.2 32.0 12.8" stroke="rgba(255,255,255,0.65)" stroke-width="1.2" stroke-linecap="round" />
                    </g>
                    <!-- Central metallic diamond stud + fang crease -->
                    <path
                        d="M 38.2 12.5 L 50.0 5.5 L 61.8 12.5 L 50.0 20.6 Z"
                        fill="url(#{uid}-metal-dark)"
                        stroke="#111217"
                        stroke-width="2.0"
                        stroke-linejoin="round"
                    />
                    <path d="M 46.8 12.2 L 53.2 12.2 M 50.0 12.2 L 50.0 16.6" stroke="#111217" stroke-width="1.25" stroke-linecap="round" />
                    <!-- Sweeping specular metallic gleam -->
                    <g clip-path="url(#{uid}-upper-clip)" opacity="0.72">
                        <rect class="avf-shark-gleam" x="-20" y="0" width="24" height="45" fill="url(#{uid}-gleam)" transform="skewX(-22)" />
                    </g>
                </g>

                <!-- Lower metallic shark-tooth jaw crown (curved upward hooks + sharp center spike) -->
                <g class="avf-shark-lower">
                    <!-- Left curved lower shark fangs -->
                    <path
                        d="M 15.0 74.0 Q 20.5 85.0 34.8 92.5 Q 37.8 84.0 35.8 77.2 Q 30.8 83.2 26.8 81.2 Q 25.2 76.2 22.8 72.6 Q 20.2 77.4 17.5 76.8 Z"
                        fill="url(#{uid}-metal)"
                        stroke="#111217"
                        stroke-width="2.0"
                        stroke-linejoin="round"
                        stroke-linecap="round"
                    />
                    <!-- Right curved lower shark fangs (exact mirror) -->
                    <g transform="translate(100, 0) scale(-1, 1)">
                        <path
                            d="M 15.0 74.0 Q 20.5 85.0 34.8 92.5 Q 37.8 84.0 35.8 77.2 Q 30.8 83.2 26.8 81.2 Q 25.2 76.2 22.8 72.6 Q 20.2 77.4 17.5 76.8 Z"
                            fill="url(#{uid}-metal)"
                            stroke="#111217"
                            stroke-width="2.0"
                            stroke-linejoin="round"
                            stroke-linecap="round"
                        />
                    </g>
                    <!-- Central tall diamond spike tooth -->
                    <path
                        d="M 50.0 73.5 L 58.2 87.8 L 50.0 99.8 L 41.8 87.8 Z"
                        fill="url(#{uid}-metal-dark)"
                        stroke="#111217"
                        stroke-width="2.0"
                        stroke-linejoin="round"
                    />
                    <path d="M 50.0 77.2 L 50.0 94.5" stroke="#111217" stroke-width="1.25" stroke-linecap="round" opacity="0.72" />
                </g>

                <!-- Animated crisp pink & silver 4-point sparkles -->
                <g class="avf-shark-spark1">
                    <path d="M -5 22 Q -4.2 26.8 0.5 27.5 Q -4.2 28.2 -5 33 Q -5.8 28.2 -10.5 27.5 Q -5.8 26.8 -5 22 Z" fill="#ff4d79" stroke="#ffffff" stroke-width="0.9" stroke-linejoin="round" />
                </g>
                <g class="avf-shark-spark2">
                    <path d="M 103 18 Q 103.6 21.8 107.4 22.4 Q 103.6 23.0 103 26.8 Q 102.4 23.0 98.6 22.4 Q 102.4 21.8 103 18 Z" fill="#ffffff" stroke="#ff4d79" stroke-width="0.8" stroke-linejoin="round" />
                </g>
                <g class="avf-shark-spark3">
                    <path d="M 10 83 Q 10.5 85.8 13.4 86.2 Q 10.5 86.7 10 89.5 Q 9.5 86.7 6.6 86.2 Q 9.5 85.8 10 83 Z" fill="#ffffff" stroke="#8b92a6" stroke-width="0.7" stroke-linejoin="round" />
                </g>
            </svg>
        {:else if frameId === "sakura"}
            <svg class="avf-svg avf-orbit" viewBox="0 0 120 120">
                <g fill="#ffb7d5">
                    <ellipse cx="60" cy="8" rx="6.5" ry="4" transform="rotate(-18 60 8)" />
                    <ellipse cx="109" cy="48" rx="5.5" ry="3.5" transform="rotate(42 109 48)" />
                    <ellipse cx="86" cy="107" rx="6" ry="3.8" transform="rotate(-35 86 107)" />
                    <ellipse cx="16" cy="76" rx="6" ry="3.8" transform="rotate(24 16 76)" />
                    <ellipse cx="26" cy="24" rx="4.5" ry="2.8" transform="rotate(60 26 24)" />
                </g>
            </svg>
        {:else if frameId === "eva"}
            <svg class="avf-svg avf-orbit-slow" viewBox="0 0 120 120" fill="none">
                <circle cx="60" cy="60" r="54" stroke="#89caff" stroke-width="2.4" stroke-dasharray="14 8 4 8" />
                <polygon points="15,28 24,20 26,33" fill="#ff3e5e" />
                <polygon points="105,28 96,20 94,33" fill="#ff3e5e" />
            </svg>
        {:else if frameId === "ice"}
            <svg class="avf-svg avf-orbit-slow" viewBox="0 0 120 120" fill="#e6f6ff">
                <circle cx="60" cy="6" r="3" />
                <circle cx="112" cy="46" r="2.6" />
                <circle cx="94" cy="104" r="3" />
                <circle cx="24" cy="100" r="2.4" />
                <circle cx="10" cy="52" r="2.8" />
                <path d="M18 18 L21 25 L28 28 L21 31 L18 38 L15 31 L8 28 L15 25 Z" fill="#ffffff" />
            </svg>
        {:else if frameId === "gold"}
            <svg class="avf-svg avf-pulse" viewBox="0 0 120 120" fill="#ffe680">
                <path d="M60 1 L62.5 8 L69.5 10.5 L62.5 13 L60 20 L57.5 13 L50.5 10.5 L57.5 8 Z" />
                <path d="M104 78 L106 83 L111 85 L106 87 L104 92 L102 87 L97 85 L102 83 Z" />
                <path d="M16 74 L17.5 78 L21.5 79.5 L17.5 81 L16 85 L14.5 81 L10.5 79.5 L14.5 78 Z" />
            </svg>
        {:else if frameId === "galaxy"}
            <svg class="avf-svg avf-orbit-slow" viewBox="0 0 120 120" fill="#ffffff">
                <circle cx="22" cy="20" r="2.2" fill="#c4b5fd" />
                <circle cx="98" cy="16" r="2.6" fill="#93c5fd" />
                <circle cx="110" cy="72" r="1.8" fill="#f9a8d4" />
                <circle cx="62" cy="113" r="2.4" fill="#ffffff" />
                <circle cx="12" cy="76" r="2" fill="#a5b4fc" />
            </svg>
        {/if}
    </div>
{/if}

<style>
    .avf-wrap {
        position: absolute;
        inset: -8%;
        border-radius: 50%;
        pointer-events: none;
        z-index: 4;
    }

    .avf-ring {
        position: absolute;
        inset: 4%;
        border-radius: 50%;
        padding: 3px;
        -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
        -webkit-mask-composite: xor;
        mask-composite: exclude;
    }

    .avf-svg {
        position: absolute;
        inset: -6%;
        width: 112%;
        height: 112%;
        overflow: visible;
    }

    @keyframes avfSpin {
        to { transform: rotate(360deg); }
    }

    @keyframes avfPulse {
        0%, 100% { transform: scale(1); opacity: 0.85; }
        50% { transform: scale(1.06); opacity: 1; }
    }

    .avf-orbit {
        animation: avfSpin 14s linear infinite;
    }

    .avf-orbit-slow {
        animation: avfSpin 22s linear infinite;
    }

    .avf-pulse {
        animation: avfPulse 2.8s ease-in-out infinite;
    }

    /* Crimson Neon */
    .avf-crimson .avf-ring {
        background: conic-gradient(from 0deg, #ff3e70, #ff99b8, #7b1fa2, #ff3e70);
        animation: avfSpin 4s linear infinite;
        box-shadow: 0 0 14px rgba(255, 62, 112, 0.72);
    }

    /* Aurora */
    .avf-aurora .avf-ring {
        background: conic-gradient(from 0deg, #2ecc71, #06b6d4, #8b5cf6, #2ecc71);
        animation: avfSpin 5s linear infinite;
        box-shadow: 0 0 14px rgba(6, 182, 212, 0.65);
    }

    /* Sakura */
    .avf-sakura .avf-ring {
        background: conic-gradient(from 0deg, #ff9ec4, #fff0f6, #ff5f96, #ffc2db, #ff9ec4);
        animation: avfSpin 9s linear infinite;
        box-shadow: 0 0 12px rgba(255, 143, 188, 0.65);
    }

    /* Eva / Rei */
    .avf-eva .avf-ring {
        background: linear-gradient(135deg, #89caff, #e0f2fe, #3b82f6, #89caff);
        box-shadow: 0 0 14px rgba(137, 202, 255, 0.65);
    }

    /* Gold */
    .avf-gold .avf-ring {
        background: conic-gradient(from 0deg, #f59e0b, #fef08a, #d97706, #fde047, #f59e0b);
        animation: avfSpin 6s linear infinite;
        box-shadow: 0 0 14px rgba(245, 158, 11, 0.65);
    }

    /* Fire */
    .avf-fire .avf-ring {
        background: conic-gradient(from 0deg, #ff4500, #ffae00, #dc2626, #ff8800, #ff4500);
        animation: avfSpin 2.6s linear infinite;
        box-shadow: 0 0 16px rgba(255, 69, 0, 0.78);
    }

    /* Ice */
    .avf-ice .avf-ring {
        background: conic-gradient(from 0deg, #7dd3fc, #f0f9ff, #38bdf8, #bae6fd, #7dd3fc);
        animation: avfSpin 10s linear infinite;
        box-shadow: 0 0 14px rgba(125, 211, 252, 0.72);
    }

    .avf-wrap.avf-cat_ears,
    .avf-wrap.avf-shark_maid {
        inset: 0;
    }

    .avf-cat-svg {
        position: absolute;
        left: -22%;
        top: -22%;
        width: 144%;
        height: 144%;
        overflow: visible;
        pointer-events: none;
    }

    .avf-shark-svg {
        position: absolute;
        left: -26%;
        top: -24%;
        width: 152%;
        height: 150%;
        overflow: visible;
        pointer-events: none;
    }

    @keyframes avfSharkJawTop {
        0%, 66%, 100% { transform: translateY(0px); }
        73% { transform: translateY(-2.4px); }
        80% { transform: translateY(2.6px); }
        86% { transform: translateY(-0.8px); }
        92% { transform: translateY(0px); }
    }

    @keyframes avfSharkJawBottom {
        0%, 66%, 100% { transform: translateY(0px); }
        73% { transform: translateY(2.2px); }
        80% { transform: translateY(-2.6px); }
        86% { transform: translateY(0.8px); }
        92% { transform: translateY(0px); }
    }

    @keyframes avfHeadbandBob {
        0%, 100% { transform: translateY(0px) rotate(0deg); }
        50% { transform: translateY(-1.4px) rotate(-0.8deg); }
    }

    @keyframes avfTailWag {
        0%, 100% { transform: rotate(-6deg); }
        50% { transform: rotate(9deg); }
    }

    @keyframes avfToothGleam {
        0%, 58% { transform: translateX(-25px) skewX(-22deg); }
        82%, 100% { transform: translateX(135px) skewX(-22deg); }
    }

    @keyframes avfSparkPop {
        0%, 100% { transform: scale(0.75); opacity: 0.45; }
        50% { transform: scale(1.18); opacity: 1; }
    }

    .avf-shark-upper {
        animation: avfSharkJawTop 4.4s ease-in-out infinite;
    }

    .avf-shark-lower {
        animation: avfSharkJawBottom 4.4s ease-in-out infinite;
    }

    .avf-shark-headband {
        transform-box: fill-box;
        transform-origin: center bottom;
        animation: avfHeadbandBob 3.8s ease-in-out infinite;
    }

    .avf-shark-tail {
        transform-origin: 82px 80px;
        animation: avfTailWag 2.8s ease-in-out infinite;
    }

    .avf-shark-gleam {
        animation: avfToothGleam 4.4s ease-in-out infinite;
    }

    .avf-shark-spark1 {
        transform-box: fill-box;
        transform-origin: center;
        animation: avfSparkPop 2.6s ease-in-out infinite;
    }

    .avf-shark-spark2 {
        transform-box: fill-box;
        transform-origin: center;
        animation: avfSparkPop 3.1s ease-in-out 0.9s infinite;
    }

    .avf-shark-spark3 {
        transform-box: fill-box;
        transform-origin: center;
        animation: avfSparkPop 2.9s ease-in-out 1.5s infinite;
    }

    @keyframes avfTwinkle {
        0%, 100% { opacity: 0.78; }
        50% { opacity: 1; }
    }

    .avf-twinkle {
        animation: avfTwinkle 2.6s ease-in-out infinite;
    }

    /* Cat Ears (Discord-style fluffy ears, no outer ring) */

    /* Galaxy */
    .avf-galaxy .avf-ring {
        background: conic-gradient(from 0deg, #4f46e5, #9333ea, #ec4899, #1d4ed8, #4f46e5);
        animation: avfSpin 7s linear infinite;
        box-shadow: 0 0 16px rgba(147, 51, 234, 0.72);
    }

    /* RGB */
    .avf-rgb .avf-ring {
        background: conic-gradient(from 0deg, #ff004c, #ff8a00, #ffe600, #00e676, #00b0ff, #b400ff, #ff004c);
        animation: avfSpin 3s linear infinite;
        box-shadow: 0 0 14px rgba(255, 255, 255, 0.35);
    }
</style>
