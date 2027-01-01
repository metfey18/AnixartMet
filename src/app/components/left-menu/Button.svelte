<script>
    import Icon from "../elements/Icon.svelte";

    export let viewportComponentIndex;
    export let icon;
    export let selected
    export let type = "viewport";
    export let modalComponent;
    export let argsComponent = null;

    let modalShowed = false;
</script>

<button class="left-menu-button" onclick={() => type == "viewport" ? updateViewportComponent(viewportComponentIndex, argsComponent) : modalShowed = !modalShowed} class:selected={selected}>
    <Icon src={icon} varColor="--main-text-color" size={{width: 20, height: 20}}/>
</button>

{#if type == "modal" && modalShowed}
<svelte:component this={modalComponent} showed={modalShowed} on:closeModal={() => modalShowed = false}></svelte:component>
{/if}

<style>
    .left-menu-button {
        display: flex;
        flex-direction: row;
        align-items: center;
        justify-content: center;
        height: calc(44px * var(--sidebar-scale, 1));
        width: calc(48px * var(--sidebar-scale, 1));
        border-radius: calc(13px * var(--sidebar-scale, 1));
        position: relative;
        transition: background-color 0.18s ease, transform 0.16s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.18s ease;
        opacity: 0.72;
    }

    .left-menu-button :global(svg) {
        width: calc(20px * var(--sidebar-scale, 1)) !important;
        height: calc(20px * var(--sidebar-scale, 1)) !important;
    }

    .left-menu-button:hover {
        opacity: 1;
        background-color: var(--select-button-left-color);
        transform: translateY(-1px);
    }

    .selected {
        opacity: 1;
        background: var(--accent-soft, rgba(var(--accent-rgb), 0.16));
        box-shadow: inset 0 0 0 1px rgba(var(--accent-rgb), 0.28);
    }

    .selected::before {
        content: "";
        position: absolute;
        left: calc(-12px * var(--sidebar-scale, 1));
        top: calc(10px * var(--sidebar-scale, 1));
        bottom: calc(10px * var(--sidebar-scale, 1));
        width: calc(3.5px * var(--sidebar-scale, 1));
        border-radius: 0 4px 4px 0;
        background: var(--accent-color, var(--accent-color));
        box-shadow: 0 0 10px rgba(var(--accent-rgb), 0.7);
    }

    .selected:hover {
        background: rgba(var(--accent-rgb), 0.22);
    }
</style>