let offlineRegistration = null;
let offlineUpdateReady = false;

function registerOffline() {
    if (!/^https?:$/i.test(window.location.protocol)) return;
    if (!document.querySelector('link[rel="manifest"]')) {
        const link = document.createElement('link');
        link.rel = 'manifest';
        link.href = 'manifest.webmanifest';
        document.head.appendChild(link);
    }
    if ('serviceWorker' in navigator) {
        let hadController = Boolean(navigator.serviceWorker.controller);
        // Never force-reload on controllerchange: an active editing session must keep unsaved work in memory.
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (hadController) offlineUpdateReady = true;
            hadController = true;
        });
        navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((registration) => {
            offlineRegistration = registration;
        }).catch(() => {});
        window.addEventListener('online', () => {
            if (offlineRegistration) offlineRegistration.update().catch(() => {});
        });
    }
}

function startSafekeeping() {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
        navigator.storage.persist().catch(() => {});
    }
}

registerOffline();
