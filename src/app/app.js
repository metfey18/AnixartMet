import './app.css';
import './mobile/mobile.css';

async function bootstrap() {
    if (typeof window !== 'undefined' && !window.anixartBridge) {
        const { installMobileBridge } = await import('./mobile/mobileBridge.js');
        installMobileBridge();
    }
    const [{ default: App }, { mount }] = await Promise.all([
        import('./App.svelte'),
        import('svelte'),
    ]);
    mount(App, {
        target: document.body,
    });
}

bootstrap();
