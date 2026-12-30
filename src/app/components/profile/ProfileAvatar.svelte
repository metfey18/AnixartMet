<script>
    import AvatarFrame from "./AvatarFrame.svelte";
    export let src, alt;
    export let size = {
        width: 100,
        height: 100
    };
    export let skeletonZIndex = 0;
    export let isOnline = false;
    export let outlineWidth = 4;
    export let frame = "none";

    let isLoaded = false;
</script>

<div class="profile-avatar" class:avatar-online={isOnline} style="--outline-width: {outlineWidth}px; --width: {size.width}px; --height: {size.height}px; --z-index: {skeletonZIndex}">
    <div class="avatar-skeleton" class:hide={isLoaded}></div>
    <img src="{src}" alt="{alt ?? "Avatar"}" onload={() => (isLoaded = true)} width={size.width} height={size.height} decoding="async" />
    <AvatarFrame frameId={frame} />
</div>

<style>
    .profile-avatar img {
        border-radius: 50%;
        width: 100%;
        height: 100%;
        display: block;
        object-fit: cover;
        image-rendering: -webkit-optimize-contrast;
        image-rendering: high-quality;
    }

    .avatar-online {
        outline: var(--outline-width) solid var(--good-reputation-color);
        border-radius: 50%;
    }

    .profile-avatar {
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
        width: var(--width);
        height: var(--height);
        min-width: var(--width);
        min-height: var(--height);
        flex-shrink: 0;
    }

    .avatar-skeleton {
        width: var(--width);
        height: var(--height);
        position: absolute;
        border-radius: 50%;
        background-color: var(--skeleton-background-color);
        animation: skeletonAnimation 3s ease-in-out 100ms infinite forwards;
    }
</style>