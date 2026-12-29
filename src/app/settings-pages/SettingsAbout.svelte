<div class="about-program flex-column">
    <div class="about-program-title flex-row">
        <img
            src="./assets/icons/anidesk-transparent.png"
            width="200px"
            alt="icon"
        />
        <div class="app-info flex-column">
            <span class="app-title">AnixartMet</span>
            <p class="app-description">
                Десктоп-клиент для <strong>Anixart</strong> с поддержкой совместного просмотра с друзьями, сохранения таймингов и кастомизации интерфейса.
            </p>
            <p class="app-tech">
                Стек: <strong>Node.js</strong>, <strong>Electron</strong>, <strong>Svelte</strong>, <strong>Anime4K WebGPU</strong> и <strong>AnixartJS</strong>.
            </p>
        </div>
    </div>
</div>

<style>
    .about-program {
        width: 100%;
        height: 100%;
        align-items: center;
    }

    .about-program-title {
        margin-top: 48px;
        width: 80%;
        align-items: center;
    }

    .app-info {
        height: auto;
        justify-content: center;
        margin-left: 24px;
    }

    .app-title {
        font-size: 26px;
        font-weight: bold;
        color: var(--main-text-color);
        width: fit-content;
    }

    .app-description {
        font-size: 14.5px;
        color: var(--main-text-color);
        line-height: 1.5;
        margin: 10px 0 6px;
    }

    .app-tech {
        font-size: 13px;
        color: var(--secondary-text-color);
        margin: 0;
    }
</style>
