let startup = null;

async function start() {
    fitToViewport();
    const restored = await restoreLastScript();
    if (restored) await openLegacyWorkspace();
    render(false);
    syncElementState();
    resetHistory();
    startSafekeeping();
    if (!restored) await openBookLibrary('first-launch');
}

function whenReady() {
    return startup || Promise.resolve();
}

window.addEventListener('DOMContentLoaded', () => { startup = start(); });
