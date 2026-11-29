const helpModal = document.getElementById('help-modal');
const helpLoadStarter = document.getElementById('helpLoadStarter');

function openHelp() {
    openModal(helpModal);
}

function renderShortcuts() {
    const box = document.getElementById('shortcutList');
    Shortcuts.GROUPS.forEach((group) => {
        const section = document.createElement('section');
        const heading = document.createElement('h4');
        heading.textContent = group.title;
        const list = document.createElement('dl');
        group.items.forEach((item) => {
            const dt = document.createElement('dt');
            item.keys.forEach((key, idx) => {
                if (idx) dt.append(' / ');
                const kbd = document.createElement('kbd');
                kbd.textContent = key;
                dt.appendChild(kbd);
            });
            const dd = document.createElement('dd');
            dd.textContent = item.action;
            list.append(dt, dd);
        });
        section.append(heading, list);
        box.appendChild(section);
    });
}

renderShortcuts();
document.getElementById('bookHelpBtn').addEventListener('click', openHelp);
helpLoadStarter.addEventListener('click', () => {
    closeModal(helpModal);
    openBookLibrary('starter');
});

document.addEventListener('keydown', (e) => {
    if (e.key === 'F1' || ((e.ctrlKey || e.metaKey) && e.key === '/')) {
        e.preventDefault();
        openHelp();
    }
});
