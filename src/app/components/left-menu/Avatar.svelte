<script>
    import AvatarFrame from "../profile/AvatarFrame.svelte";
    import { selectedAvatarFrame } from "../../avatarFrames.js";
    export let onClickCallback;
    export let avatar;
</script>

<button class="left-menu-profile" onclick='{onClickCallback}'>
    <div class="left-menu-avatar-wrap">
        <img width="46" height="46" src={avatar} alt="avatar">
        <AvatarFrame frameId={$selectedAvatarFrame} />
    </div>
</button>

<style>
    .left-menu-avatar-wrap {
        position: relative;
        width: 46px;
        height: 46px;
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .left-menu-profile img {
        border-radius: 50%;
        width: 46px;
        height: 46px;
        object-fit: cover;
        display: block;
    }

    .left-menu-profile {
        margin-bottom: 12px;
        margin-top: 2px;
        overflow: visible;
    }
</style>