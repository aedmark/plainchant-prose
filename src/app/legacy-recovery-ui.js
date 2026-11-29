/* Explicit read/export/delete recovery path for saved v2 legacy HTML/CSS/JS projects (P5-08, D-057). */
const libraryModal = document.getElementById('library-modal');
const libraryList = document.getElementById('library-list');
const librarySearch = document.getElementById('librarySearch');
const libraryStatus = document.getElementById('library-status');
const libViewScripts = document.getElementById('libViewScripts');
const libViewTrash = document.getElementById('libViewTrash');
const libStarterBtn = document.getElementById('libStarterBtn');

const LEGACY_SCRIPTS_KEY = 'plainchant_prose_scripts';
let legacyView = 'active';
let legacyDb = null;
let legacySource = 'idb';
let legacyScripts = {};
let lastLegacyExport = null;

function readLegacyLocalScripts() {
    try {
        const raw = localStorage.getItem(LEGACY_SCRIPTS_KEY);
        return raw ? JSON.parse(raw) : {};
    } catch (e) {
        return {};
    }
}

async function loadLegacyStore() {
    if (window.indexedDB) {
        try {
            const db = await Store.open(window.indexedDB);
            if (db) {
                if (legacyDb && legacyDb !== db) legacyDb.close();
                legacyDb = db;
                const data = await Store.loadAll(legacyDb);
                legacySource = 'idb';
                legacyScripts = Library.purgeExpired(data.scripts || {}, Date.now()).scripts || {};
                return;
            }
        } catch (e) {
        }
    }
    legacySource = 'local';
    legacyScripts = Library.purgeExpired(readLegacyLocalScripts(), Date.now()).scripts || {};
}

async function saveLegacyScripts(next, removedIds = []) {
    legacyScripts = next;
    if (legacySource === 'idb' && legacyDb) {
        await Store.write(legacyDb, { put: Object.values(next || {}), remove: removedIds, meta: {} });
        return;
    }
    try { localStorage.setItem(LEGACY_SCRIPTS_KEY, JSON.stringify(next)); } catch (e) {
    }
}

function safeLegacyZipName(title) {
    return slugifyTitle(title || 'legacy-project') + '.zip';
}

function downloadLegacyZip(fileName, bytes) {
    const blob = new Blob([bytes], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function exportLegacyProjectZip(script) {
    const files = Project.unpack(script.content);
    const entries = Project.normalizeEntries(files);
    const zipEntries = Object.keys(entries).sort().map((path) => ({ path, data: entries[path] }));
    if (legacySource === 'idb' && legacyDb) {
        const assets = await Store.loadAssets(legacyDb, script.id);
        for (const assetPath of Object.keys(assets).sort()) {
            const blob = assets[assetPath];
            const bytes = blob && typeof blob.arrayBuffer === 'function'
                ? new Uint8Array(await blob.arrayBuffer())
                : new Uint8Array(blob || 0);
            zipEntries.push({ path: assetPath, data: bytes });
        }
    }
    const bytes = Zip.build(zipEntries);
    const fileName = safeLegacyZipName(script.title);
    lastLegacyExport = { id: script.id, fileName, bytes };
    downloadLegacyZip(fileName, bytes);
    libraryStatus.textContent = 'Exported ' + fileName + ' (' + zipEntries.length + ' files).';
}

function renderLegacyProjects() {
    const base = legacyView === 'trash' ? Library.trashed(legacyScripts) : Library.active(legacyScripts);
    const list = Library.search(base, librarySearch.value);
    const now = Date.now();
    libraryList.textContent = '';

    if (!list.length) {
        const empty = document.createElement('p');
        empty.className = 'empty-msg';
        empty.textContent = librarySearch.value.trim()
            ? 'No matching legacy projects found.'
            : (legacyView === 'trash' ? 'Recently deleted legacy projects is empty.' : 'No saved legacy projects found.');
        libraryList.appendChild(empty);
        return;
    }

    list.forEach((script) => {
        const row = document.createElement('div');
        row.className = 'script-item';

        const info = document.createElement('div');
        info.className = 'script-info';
        const titleEl = document.createElement('div');
        titleEl.className = 'script-open';
        const strong = document.createElement('strong');
        strong.textContent = script.title || 'Untitled Page';
        const span = document.createElement('span');
        const entryCount = Object.keys(Project.normalizeEntries(Project.unpack(script.content))).length;
        span.textContent = legacyView === 'trash'
            ? 'Deleted · ' + Library.daysLeft(script, now) + 'd left · ' + entryCount + ' files'
            : Library.relativeTime(script.updatedAt, now) + ' · ' + entryCount + ' files';
        titleEl.append(strong, span);
        info.appendChild(titleEl);

        const actions = document.createElement('div');
        actions.className = 'script-actions';

        const exportBtn = document.createElement('button');
        exportBtn.type = 'button';
        exportBtn.className = 'mini';
        exportBtn.textContent = 'Export ZIP';
        exportBtn.addEventListener('click', () => {
            exportLegacyProjectZip(script).catch((err) => {
                libraryStatus.textContent = err.message || 'Could not export legacy project.';
            });
        });
        actions.appendChild(exportBtn);

        if (legacyView === 'trash') {
            const restoreBtn = document.createElement('button');
            restoreBtn.type = 'button';
            restoreBtn.className = 'mini';
            restoreBtn.textContent = 'Restore';
            restoreBtn.addEventListener('click', async () => {
                await saveLegacyScripts(Library.restore(legacyScripts, script.id));
                libraryStatus.textContent = 'Restored ' + (script.title || 'legacy project') + '.';
                renderLegacyProjects();
            });
            actions.appendChild(restoreBtn);
        }

        const purgeBtn = document.createElement('button');
        purgeBtn.type = 'button';
        purgeBtn.className = 'mini danger-mini';
        purgeBtn.textContent = 'Delete forever';
        purgeBtn.addEventListener('click', async () => {
            const confirmed = await askConfirm({
                title: 'Delete legacy project forever',
                message: 'Permanently delete "' + (script.title || 'Untitled Page') + '" from local legacy storage? Export a ZIP first if you still need it.',
                okLabel: 'Delete forever',
                danger: true
            });
            if (!confirmed) return;
            await saveLegacyScripts(Library.removeForever(legacyScripts, script.id), [script.id]);
            libraryStatus.textContent = 'Deleted ' + (script.title || 'legacy project') + '.';
            renderLegacyProjects();
        });
        actions.appendChild(purgeBtn);

        row.append(info, actions);
        libraryList.appendChild(row);
    });
}

function setLegacyView(view) {
    legacyView = view;
    libViewScripts.setAttribute('aria-pressed', String(view === 'active'));
    libViewTrash.setAttribute('aria-pressed', String(view === 'trash'));
    renderLegacyProjects();
}

async function openLegacyRecoveryModal() {
    libraryStatus.textContent = '';
    librarySearch.value = '';
    await loadLegacyStore();
    setLegacyView('active');
    openModal(libraryModal, { focus: '#librarySearch' });
}

async function checkLegacyRecoveryNotice() {
    await loadLegacyStore();
    const userProjects = Library.active(legacyScripts).filter((s) => !Project.isLegacyStarter(s.content));
    if (userProjects.length) {
        showNotice('Saved legacy projects are available to export under Legacy projects.');
    }
}

document.getElementById('bookLegacyBtn').addEventListener('click', openLegacyRecoveryModal);
librarySearch.addEventListener('input', renderLegacyProjects);
libViewScripts.addEventListener('click', () => setLegacyView('active'));
libViewTrash.addEventListener('click', () => setLegacyView('trash'));
libStarterBtn.addEventListener('click', () => {
    closeModal(libraryModal);
    openBookLibrary('starter');
});
