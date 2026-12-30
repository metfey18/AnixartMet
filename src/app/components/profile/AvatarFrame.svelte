<script>
    export let frameId = "none";
</script>

{#if frameId && frameId !== "none"}
    <div class="avf-wrap avf-{frameId}" aria-hidden="true">
        <div class="avf-ring"></div>

        {#if frameId === "cat_ears"}
            <svg class="avf-svg avf-ears" viewBox="0 0 120 120" fill="none">
                <path d="M18 46 L14 14 L44 30 Z" fill="#181920" stroke="#ff5c8a" stroke-width="3.2" stroke-linejoin="round" />
                <path d="M22 40 L20 22 L37 32 Z" fill="#ff5c8a" opacity="0.88" />
                <path d="M102 46 L106 14 L76 30 Z" fill="#181920" stroke="#ff5c8a" stroke-width="3.2" stroke-linejoin="round" />
                <path d="M98 40 L100 22 L83 32 Z" fill="#ff5c8a" opacity="0.88" />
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

    /* Cat Ears */
    .avf-cat_ears .avf-ring {
        background: linear-gradient(180deg, #ff5c8a, #a855f7);
        box-shadow: 0 0 12px rgba(255, 92, 138, 0.55);
    }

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
