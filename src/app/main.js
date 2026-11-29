let startup = null;

async function start() {
    await openBookLibrary('first-launch');
    if (typeof checkLegacyRecoveryNotice === 'function') await checkLegacyRecoveryNotice();
}

function whenReady() {
    return startup || Promise.resolve();
}

window.addEventListener('DOMContentLoaded', () => { startup = start(); });
