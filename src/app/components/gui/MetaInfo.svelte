<script>
    export let subTitle;
    export let title = "AnixartMet";
</script>

<svelte:head>
    <title>{subTitle ? `${subTitle} - ${title}` : title}</title>
</svelte:head>