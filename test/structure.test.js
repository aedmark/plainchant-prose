const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'app.html'), 'utf8');
const appDir = path.join(root, 'src', 'app');
const onDisk = fs.readdirSync(appDir).filter((f) => f.endsWith('.js')).sort();
const listed = Array.from(html.matchAll(/<script src="src\/app\/([^"]+)"><\/script>/g)).map((m) => m[1]);
const MAX_LINES = 500;

test('structure: app.html loads every file in src/app exactly once, and no file that does not exist', () => {
    assert.deepEqual(listed.slice().sort(), onDisk, 'the script tags and src/app/ disagree');
    assert.equal(new Set(listed).size, listed.length, 'a script is listed twice');
});

test('structure: the app scripts are loaded after the src/ modules they use, and main.js is last', () => {
    const order = Array.from(html.matchAll(/<script src="([^"]+)"><\/script>/g)).map((m) => m[1]);
    [
        'src/project.js', 'src/library.js', 'src/store-schema.js', 'src/book-recovery.js', 'src/store.js',
        'src/filesync.js', 'src/finding.js', 'src/zip.js', 'src/book-index.js', 'src/splice.js',
        'src/prose.js', 'src/stats.js', 'src/narration.js', 'src/book-change.js', 'src/book-versions.js',
        'src/markdown-export.js', 'src/shortcuts.js', 'src/xml-ast.js', 'src/book-template.js', 'src/book.js',
        'src/book-export.js', 'src/prose-xhtml.js', 'src/epub-handoff.js', 'src/docx-export.js',
        'src/epub.js', 'src/book-archive.js', 'src/docx.js'
    ].forEach((m) => {
        assert.ok(order.indexOf(m) !== -1 && order.indexOf(m) < order.indexOf('src/app/core.js'), m + ' must load before the app scripts');
    });
    assert.equal(order[order.length - 1], 'src/app/main.js');
    assert.equal(order.indexOf('src/app/core.js'), order.indexOf('src/docx.js') + 1, 'core.js must be the first app script');
});

test('structure: no inline script has crept into app.html', () => {
    const inline = Array.from(html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)).filter((m) => m[1].trim() !== '');
    assert.equal(inline.length, 0, inline.length + ' inline script(s) with code');
});

test('structure: each app script is valid JavaScript', () => {
    listed.forEach((f) => {
        try { new vm.Script(fs.readFileSync(path.join(appDir, f), 'utf8'), { filename: f }); }
        catch (e) { assert.ok(false, f + ': ' + e.message); }
    });
});

test('structure: together they are one program, so no name is declared twice across files', () => {
    const combined = listed.map((f) => fs.readFileSync(path.join(appDir, f), 'utf8')).join('\n;\n');
    try { new vm.Script(combined, { filename: 'src/app/*.js (concatenated in load order)' }); }
    catch (e) { assert.ok(false, e.message); }
});

test('structure: no app script has grown past ' + MAX_LINES + ' lines', () => {
    listed.forEach((f) => {
        const lines = fs.readFileSync(path.join(appDir, f), 'utf8').split('\n').length;
        assert.ok(lines <= MAX_LINES, f + ' is ' + lines + ' lines');
    });
});

test('structure: the app stylesheet is linked and no inline <style> is in app.html', () => {
    const links = Array.from(html.matchAll(/<link rel="stylesheet" href="(src\/[^"]+)">/g)).map((m) => m[1]);
    assert.deepEqual(links, ['src/styles.css']);
    assert.ok(fs.existsSync(path.join(root, 'src', 'styles.css')), 'src/styles.css is linked but missing');
    assert.ok(!/<style[\s>]/.test(html), 'an inline <style> block is present');
});

const readRoot = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const css = readRoot('src/styles.css');
const fontUrls = Array.from(css.matchAll(/url\('\.\.\/(fonts\/[^']+)'\)/g)).map((m) => m[1]);
const manifest = JSON.parse(readRoot('manifest.webmanifest'));

test('offline: the page, home page, stylesheets, manifest, and service worker load nothing from another site', () => {
    assert.ok(!/(?:src|href)="(?:https?:)?\/\//i.test(html), 'app.html links to another site');
    assert.ok(!/url\(\s*['"]?(?:https?:)?\/\//i.test(css), 'styles.css loads something from another site');
    assert.ok(!/@import/.test(css), 'styles.css imports another stylesheet');
    const home = readRoot('index.html');
    assert.ok(!/<script[^>]*\ssrc="(?:https?:)?\/\//i.test(home), 'index.html loads an external script');
    assert.ok(!/<link[^>]*\shref="(?:https?:)?\/\//i.test(home), 'index.html links an external resource');
    const homeCss = readRoot('src/home.css');
    assert.ok(!/url\(\s*['"]?(?:https?:)?\/\//i.test(homeCss) && !/@import/.test(homeCss), 'home.css loads nothing from another site');
    const swText = readRoot('sw.js');
    assert.ok(!/https?:\/\/|importScripts\s*\(/i.test(swText), 'sw.js references no external host');
    assert.ok(!/https?:\/\//i.test(readRoot('manifest.webmanifest')), 'manifest.webmanifest references no external host');
    const offlineScript = readRoot('src/app/offline.js');
    assert.includes(offlineScript, "updateViaCache: 'none'");
    assert.ok(!/location\.reload\s*\(/.test(offlineScript), 'offline.js never force-reloads an active editing session');
});

test('offline: manifest declares identity, scope, display, theme, and valid PNG icon dimensions', () => {
    assert.equal(manifest.id, './app.html');
    assert.equal(manifest.scope, './');
    assert.equal(manifest.start_url, './app.html');
    assert.equal(manifest.display, 'standalone');
    assert.ok(manifest.background_color && manifest.theme_color, 'manifest defines theme and background colors');
    const readPngDimensions = (rel) => {
        const buf = fs.readFileSync(path.join(root, rel));
        assert.equal(buf.slice(0, 8).toString('hex'), '89504e470d0a1a0a', rel + ' is not a valid PNG');
        return buf.readUInt32BE(16) + 'x' + buf.readUInt32BE(20);
    };
    const byPurpose = new Map();
    manifest.icons.forEach((icon) => {
        assert.ok(fs.existsSync(path.join(root, icon.src)), 'manifest icon missing: ' + icon.src);
        if (/\.png$/i.test(icon.src)) assert.equal(readPngDimensions(icon.src), icon.sizes, icon.src + ' dimensions match sizes');
        byPurpose.set(icon.sizes + ':' + icon.purpose, icon.src);
    });
    assert.ok(byPurpose.has('192x192:any'), 'manifest includes 192x192 any icon');
    assert.ok(byPurpose.has('512x512:any'), 'manifest includes 512x512 any icon');
    assert.ok(byPurpose.has('512x512:maskable'), 'manifest includes 512x512 maskable icon');
});

test('offline: the service worker keeps a copy of exactly the files the app uses, and all of them exist', () => {
    const sw = readRoot('sw.js');
    const swListed = Array.from(sw.match(/const APP_FILES = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)).map((m) => m[1]);
    assert.equal(new Set(swListed).size, swListed.length, 'a file is listed twice');
    const pageLinks = Array.from(html.matchAll(/<link [^>]*href="([^"]+)"/g)).map((m) => m[1]);
    const scripts = Array.from(html.matchAll(/<script src="([^"]+)"[^>]*><\/script>/g)).map((m) => m[1]);
    const expected = ['./', 'index.html', 'app.html', 'src/home.css', 'manifest.webmanifest'].concat(pageLinks, scripts, fontUrls, manifest.icons.map((i) => i.src));
    assert.deepEqual(swListed.slice().sort(), Array.from(new Set(expected)).sort());
    swListed.filter((f) => f !== './').forEach((f) => assert.ok(fs.existsSync(path.join(root, f)), f + ' is listed but missing'));
});

test('structure: Prose folder sync keeps authority in memory and browser transfer is explicit', () => {
    const order = Array.from(html.matchAll(/<script src="([^"]+)"><\/script>/g)).map((m) => m[1]);
    assert.ok(order.indexOf('src/book-archive.js') > order.indexOf('src/zip.js'));
    assert.ok(order.indexOf('src/book-archive.js') > order.indexOf('src/epub.js'));
    assert.ok(order.indexOf('src/book-archive.js') < order.indexOf('src/app/core.js'));
    const sync = readRoot('src/app/book-sync.js');
    ['showDirectoryPicker', 'FileSystemDirectoryHandle', 'permissionToken', 'rootPath'].forEach((needle) => {
        assert.excludes(sync, needle);
    });
    assert.includes(sync, "subtle.digest('SHA-256'");
    assert.includes(sync, 'FileSync.preflight');
});

test('structure: the Help guide renders the shortcut cheat sheet from shortcuts.js', () => {
    ['id="shortcutList"', 'id="shortcutsHeading"'].forEach((needle) => assert.includes(html, needle));
    const order = Array.from(html.matchAll(/<script src="([^"]+)"><\/script>/g)).map((m) => m[1]);
    assert.ok(order.indexOf('src/shortcuts.js') !== -1 && order.indexOf('src/shortcuts.js') < order.indexOf('src/app/core.js'), 'shortcuts.js loads before the app scripts');
    assert.includes(readRoot('src/app/help.js'), 'Shortcuts.GROUPS');
});

test('structure: inherited Studio workspace, Stage, Inspector, and Prism are retired with explicit legacy ZIP recovery (P5-08)', () => {
    ['stageFrame', 'inspectorPanel', 'fileExplorer', 'id="versions-modal"', 'id="assets-modal"', 'id="export-modal"',
        'fileMenu', 'dockMenu', 'contextMenu', 'src/vendor/prism', 'src/app/stage.js', 'src/app/inspector-ui.js',
        'src/code-shade.js'].forEach((retired) => assert.excludes(html, retired, 'retired Studio artifact in app.html: ' + retired));

    [
        'src/app/stage.js', 'src/app/inspector-ui.js', 'src/app/explorer-ui.js', 'src/app/panes.js',
        'src/app/persistence.js', 'src/app/library-ui.js', 'src/app/layout.js', 'src/app/menus.js',
        'src/vendor/prism/prism.js', 'src/code-shade.js', 'src/dom-outline.js', 'src/parts.js',
        'src/links.js', 'src/imagelib.js', 'src/hints.js', 'src/projectlink.js', 'src/format.js', 'src/importing.js'
    ].forEach((rel) => assert.ok(!fs.existsSync(path.join(root, rel)), 'retired file still exists: ' + rel));

    assert.includes(html, '<script src="src/app/legacy-recovery-ui.js"></script>');
    assert.includes(readRoot('sw.js'), "'src/app/legacy-recovery-ui.js'");
    const recovery = readRoot('src/app/legacy-recovery-ui.js');
    ['bookLegacyBtn', 'Export ZIP', 'Zip.build', 'Project.unpack', 'Store.loadAssets'].forEach((needle) => {
        assert.includes(recovery, needle);
    });
    assert.includes(html, 'id="bookSettingsBtn"');
    assert.includes(readRoot('src/app/settings.js'), 'bookSettingsBtn');
});

test('desktop: book folders use opaque dialog authority, confined commands, and retained recovery (P1-07)', () => {
    const main = readRoot('src-tauri/src/main.rs');
    const native = readRoot('src-tauri/src/native_books.rs');
    const adapter = readRoot('src/app/tauri-book-folder.js');
    ['open_project_folder', 'open_project_folder_at', 'use_project_folder', 'save_project_folder', 'TcpListener']
        .forEach((needle) => assert.excludes(main, needle));
    ['select_book_folder', 'scan_book_folder', 'read_book_entry', 'write_book_entry', 'delete_book_entry',
        'move_book_entry', 'finalize_book_operations', 'rollback_book_operations', 'review_book_recovery',
        'resolve_book_recovery', 'save_working_copy_zip', 'start_book_folder_watch',
        'stop_book_folder_watch', 'release_book_folder'].forEach((needle) => assert.includes(main, needle));
    ['openat2', 'ResolveFlags::BENEATH', 'ResolveFlags::NO_SYMLINKS', 'folder-changed-before-write',
        '.plainchant-prose-recovery', 'unicode_normalization', 'Duration::from_millis(250)']
        .forEach((needle) => assert.includes(native, needle));
    ['authorityId', "invoke('select_book_folder'", "invoke('finalize_book_operations'", 'expectedExact']
        .forEach((needle) => assert.includes(adapter, needle));
    ['rootPath', 'permissionToken', 'showDirectoryPicker'].forEach((needle) => assert.excludes(adapter, needle));
    assert.includes(html, '<script src="src/app/tauri-book-folder.js"></script>');
    assert.includes(readRoot('sw.js'), "'src/app/tauri-book-folder.js'");
});

test('structure: the home page is a self-contained how-to whose links and anchors resolve (index.html)', () => {
    const home = readRoot('index.html');
    assert.ok(!/<script\b/i.test(home) && !/<style\b/i.test(home), 'index.html has no inline or external scripts or inline styles');
    const local = Array.from(home.matchAll(/(?:href|src)="([^"#:]+)(?:#[^"]*)?"/g)).map((m) => m[1]).filter((u) => !/^(https?:|mailto:)/.test(u));
    assert.ok(local.length >= 4, 'the page links to its stylesheet, app, overview, and licence');
    local.forEach((u) => assert.ok(fs.existsSync(path.join(root, u)), 'index.html links to a missing file: ' + u));
    const ids = new Set(Array.from(home.matchAll(/\bid="([^"]+)"/g)).map((m) => m[1]));
    Array.from(home.matchAll(/href="#([^"]+)"/g)).forEach((m) => assert.ok(ids.has(m[1]), 'index.html links to a missing anchor #' + m[1]));
    ['href="app.html"', 'href="README.md"', 'href="LICENSE"', '<h1 id="title">'].forEach((needle) => assert.includes(home, needle));
    assert.ok(!/(?:src|href)="(?:https?:)?\/\/(?!github\.com\/aedmark\/)/i.test(home), 'the only outside links are to the project repositories');
    const homeCss = readRoot('src/home.css');
    assert.ok(!/url\(\s*['"]?(?:https?:)?\/\//i.test(homeCss) && !/@import/.test(homeCss), 'home.css loads nothing from another site');
});

test('structure: Plainchant Prose owns every application, storage, cache, package, and desktop identifier (P0-04)', () => {
    const files = ['app.html', 'index.html', 'manifest.webmanifest', 'sw.js', 'package.json',
        'src-tauri/Cargo.toml', 'src-tauri/Cargo.lock', 'src-tauri/tauri.conf.json', 'src-tauri/src/main.rs',
        'src-tauri/linux/plainchant-prose.desktop'];
    const walk = (dir) => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
    walk('src').filter((f) => /\.(js|css|md)$/.test(f)).forEach((f) => files.push(f));
    const inherited = ['plainchant' + '-scribe', 'plainchant' + '_scribe', 'plainchant' + 'Scribe', 'io.plainchant.' + 'scribe'];
    files.forEach((f) => inherited.forEach((name) => assert.ok(!readRoot(f).includes(name), f + ' still uses an inherited application identifier')));
    inherited.forEach((name) => assert.ok(!files.some((f) => f.includes(name)), 'an inherited identifier remains in a path'));
    files.forEach((f) => assert.ok(!/plainchant[-_ ]web|plainchantWeb|io\.plainchant\.web/i.test(readRoot(f)), f + ' still uses the Plainchant Web name'));
    const manifest = JSON.parse(readRoot('manifest.webmanifest'));
    const pkg = JSON.parse(readRoot('package.json'));
    const conf = JSON.parse(readRoot('src-tauri/tauri.conf.json'));
    assert.deepEqual([manifest.name, manifest.short_name, pkg.name, conf.productName, conf.identifier],
        ['Plainchant Prose', 'Prose', 'plainchant-prose', 'Plainchant Prose', 'io.plainchant.prose']);
    assert.includes(readRoot('src/store.js'), "'plainchant_prose'");
    assert.includes(readRoot('sw.js'), "'plainchant-prose-v15'");
    assert.includes(readRoot('src/app/settings.js'), "'plainchant_prose_settings'");
    assert.includes(readRoot('src/app/book-persistence.js'), "'plainchant_prose_books'");
});

test('desktop: the Prose shell has a strict CSP, Linux bundle metadata, clean staging, and narrow allow-lists (P0-04, P5-02, D-017, D-053)', () => {
    const conf = JSON.parse(readRoot('src-tauri/tauri.conf.json'));
    assert.equal(conf.app.withGlobalTauri, false);
    assert.ok(!conf.app.security.assetProtocol || !conf.app.security.assetProtocol.enable, 'assetProtocol stays disabled');
    assert.ok(!conf.app.security.dangerousDisableAssetCspModification, 'asset CSP modification stays disabled');
    const csp = conf.app.security.csp;
    ["default-src 'self'", "script-src 'self' 'nonce-plainchant-prose-stage'", "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:", "font-src 'self'", "connect-src 'self' ipc: http://ipc.localhost",
        "object-src 'none'", "base-uri 'self'", "form-action 'none'", "frame-src 'self' blob:",
        "frame-ancestors 'none'"].forEach((directive) => assert.includes(csp, directive));
    assert.ok(!/script-src[^;]*unsafe-inline/.test(csp), 'unmarked application scripts cannot run inline');

    assert.equal(conf.bundle.active, true);
    assert.deepEqual(conf.bundle.targets, ['deb', 'rpm', 'appimage']);
    assert.equal(conf.bundle.category, 'Productivity');
    assert.ok(conf.bundle.shortDescription && conf.bundle.longDescription, 'Linux bundle descriptions are present');
    assert.equal(conf.bundle.licenseFile, '../LICENSE');
    assert.equal(conf.bundle.linux.deb.desktopTemplate, 'linux/plainchant-prose.desktop');
    assert.equal(conf.bundle.linux.rpm.desktopTemplate, 'linux/plainchant-prose.desktop');
    assert.ok(fs.existsSync(path.join(root, 'src-tauri', 'linux', 'plainchant-prose.desktop')), 'desktop template exists');
    const iconBuf = fs.readFileSync(path.join(root, 'src-tauri', 'icons', 'icon.png'));
    assert.equal(iconBuf.slice(0, 8).toString('hex'), '89504e470d0a1a0a', 'Tauri icon is a valid PNG');
    assert.equal(iconBuf.readUInt32BE(16) + 'x' + iconBuf.readUInt32BE(20), '512x512', 'Tauri icon is 512x512');
    assert.includes(readRoot('src-tauri/build.rs'), 'remove_dir_all(&dist)');

    const cap = JSON.parse(readRoot('src-tauri/capabilities/default.json'));
    assert.deepEqual(cap.windows, ['main']);
    assert.equal(cap.remote, undefined);
    assert.deepEqual(cap.permissions, ['core:event:allow-listen', 'core:event:allow-unlisten']);

    const mainRs = readRoot('src-tauri/src/main.rs');
    const handlerMatch = mainRs.match(/tauri::generate_handler!\[([\s\S]*?)\]/);
    assert.ok(handlerMatch, 'tauri::generate_handler! list is present');
    const commands = handlerMatch[1].split(',').map((s) => s.trim()).filter(Boolean).sort();
    assert.deepEqual(commands, [
        'delete_book_entry', 'finalize_book_operations', 'move_book_entry', 'read_book_entry',
        'release_book_folder', 'resolve_book_recovery', 'review_book_recovery', 'rollback_book_operations',
        'save_book_file', 'save_working_copy_zip', 'scan_book_folder', 'select_book_folder',
        'start_book_folder_watch', 'stop_book_folder_watch', 'write_book_entry'
    ]);

    const walkJs = (dir) => fs.readdirSync(path.join(root, dir), { withFileTypes: true })
        .flatMap((e) => (e.isDirectory() ? walkJs(path.join(dir, e.name)) : [path.join(dir, e.name)]))
        .filter((f) => f.endsWith('.js'));
    walkJs('src').forEach((f) => assert.excludes(readRoot(f), '__TAURI__', f + ' must not access window.__TAURI__'));
    const bridge = readRoot('src/app/tauri-book-folder.js');
    assert.includes(bridge, '__TAURI_INTERNALS__');
    assert.includes(readRoot('src/project.js'), 'id="pc-bridge-script" nonce="plainchant-prose-stage"');
});

// Runs sw.js in a sandbox with fake caches and network. The harness is synchronous, so promises are a synchronous
// stand-in that can also reject.
function runServiceWorker(network, opts = {}) {
    const settle = (ok, value) => ({
        then(onOk, onBad) {
            const f = ok ? onOk : onBad;
            if (!f) return settle(ok, value);
            try { return lift(f(value)); } catch (err) { return settle(false, err); }
        },
        catch(onBad) { return this.then(null, onBad); }
    });
    const lift = (v) => (v && typeof v.then === 'function' ? v : settle(true, v));
    const Sync = {
        resolve: lift,
        reject: (e) => settle(false, e),
        all: (list) => {
            const out = [];
            for (let i = 0; i < list.length; i++) {
                let err = null, failed = false;
                lift(list[i]).then((v) => { out[i] = v; }, (e) => { failed = true; err = e; });
                if (failed) return settle(false, err);
            }
            return lift(out);
        }
    };
    const handlers = {}, opened = [], fetched = [], added = [];
    let skipWaitingCalls = 0;
    const origin = 'http://localhost:8081';
    const store = opts.preExisting ? Object.assign({}, opts.preExisting) : {
        'plainchant-prose-v1': {}, 'plainchant-prose-v2': {}, 'plainchant-prose-v3': {}, 'plainchant-prose-v4': {},
        'plainchant-prose-v5': {}, 'plainchant-prose-v6': {}, 'plainchant-prose-v7': {}, 'plainchant-prose-v8': {},
        'plainchant-prose-v9': {}, 'plainchant-prose-v10': {}, 'plainchant-prose-v11': {}, 'plainchant-prose-v12': {},
        'plainchant-prose-v13': {},
        'plainchant-prose-v15': { [origin + '/app.html']: 'cached app' },
        'plainchant-web-v1': { [origin + '/app.html']: 'web app', [origin + '/missing.js']: 'web file' },
        'other-app': {}
    };
    const caches = {
        keys: () => Sync.resolve(Object.keys(store)),
        delete: (k) => { delete store[k]; return Sync.resolve(true); },
        open: (k) => {
            opened.push(k);
            store[k] = store[k] || {};
            return Sync.resolve({
                match: (key) => Sync.resolve(store[k][key]),
                put: (key, res) => { store[k][key] = res; return Sync.resolve(); },
                addAll: (reqs) => {
                    if (opts.failAddAll) return Sync.reject(new Error('partial install failure'));
                    added.push.apply(added, reqs);
                    return Sync.resolve();
                }
            });
        },
        match: () => { throw new Error('caches.match searches every app\'s cache on the origin'); }
    };
    function Request(url, init) { this.url = url; this.cache = init && init.cache; this.credentials = init && init.credentials; }
    const Response = { error: () => 'network error' };
    const fetch = (url, init) => { fetched.push([url, init]); return network(url); };
    const self = {
        location: { origin: origin, href: origin + '/sw.js' },
        addEventListener: (type, fn) => { handlers[type] = fn; },
        skipWaiting: () => { skipWaitingCalls += 1; },
        clients: { claim: () => Sync.resolve() }
    };
    vm.runInNewContext(readRoot('sw.js'), { self: self, caches: caches, fetch: fetch, Request: Request, Response: Response, URL: URL, Promise: Sync });
    const get = (url, method) => {
        let answer, intercepted = false;
        handlers.fetch({ request: { method: method || 'GET', url: url }, respondWith: (p) => { intercepted = true; p.then((v) => { answer = v; }); } });
        return { answer: answer, intercepted: intercepted };
    };
    const install = () => {
        let outcome = { settled: false, rejected: false };
        handlers.install({
            waitUntil: (p) => p.then(() => { outcome.settled = true; }, () => { outcome.rejected = true; })
        });
        return outcome;
    };
    return {
        handlers: handlers, store: store, opened: opened, fetched: fetched, added: added,
        get: get, install: install, origin: origin, Sync: Sync,
        getSkipWaitingCalls: () => skipWaitingCalls
    };
}

test('offline: the service worker touches only Prose\'s own caches, so an app on the same origin keeps its cache', () => {
    const sw = runServiceWorker((url) => { throw new Error('no network in this test: ' + url); });
    sw.handlers.activate({ waitUntil: () => {} });
    assert.deepEqual(Object.keys(sw.store).sort(), ['other-app', 'plainchant-prose-v15', 'plainchant-web-v1'], 'only an old Prose cache is deleted');
    const offline = runServiceWorker(() => offline.Sync.reject(new Error('offline')));
    assert.equal(offline.get(offline.origin + '/missing.js').answer, 'network error', 'a miss offline is not answered from another app\'s cache');
    assert.ok(offline.opened.every((k) => k === 'plainchant-prose-v15'), offline.opened.join());
});

test('offline: failed or partial install cleans up only a brand-new cache and leaves existing caches intact', () => {
    const freshFail = runServiceWorker(() => freshFail.Sync.reject(new Error('offline')), {
        failAddAll: true,
        preExisting: { 'plainchant-prose-v13': { 'http://localhost:8081/app.html': 'old app' }, 'plainchant-web-v1': { 'http://localhost:8081/app.html': 'web app' } }
    });
    const out = freshFail.install();
    assert.equal(out.rejected, true, 'partial install rejects');
    assert.equal(freshFail.getSkipWaitingCalls(), 0, 'failed install never calls skipWaiting');
    assert.deepEqual(Object.keys(freshFail.store).sort(), ['plainchant-prose-v13', 'plainchant-web-v1'], 'incomplete new cache is removed while old and sibling caches remain');

    const existingFail = runServiceWorker(() => existingFail.Sync.reject(new Error('offline')), {
        failAddAll: true,
        preExisting: { 'plainchant-prose-v15': { 'http://localhost:8081/app.html': 'active app' } }
    });
    assert.equal(existingFail.install().rejected, true);
    assert.equal(existingFail.store['plainchant-prose-v15']['http://localhost:8081/app.html'], 'active app', 'an existing cache is never deleted if addAll fails');
});

test('offline: app files come from the network first, refresh the cache, fall back on 5xx, and ignore non-app or foreign responses', () => {
    const fresh = { ok: true, status: 200, type: 'basic', url: 'http://localhost:8081/app.html', body: 'new app', clone: () => ({ ok: true, body: 'new app (copy)' }) };
    const extra = { ok: true, status: 200, type: 'basic', url: 'http://localhost:8081/extra.json', body: 'extra', clone: () => ({ ok: true, body: 'extra (copy)' }) };
    const opaque = { ok: true, status: 200, type: 'opaque', url: 'https://cdn.example/app.html', body: 'foreign', clone: () => ({ body: 'bad' }) };
    const sw = runServiceWorker((url) => {
        if (/missing/.test(url)) return sw.Sync.resolve({ ok: false, status: 404, clone: () => { throw new Error('404 is not stored'); } });
        if (/outage/.test(url)) return sw.Sync.resolve({ ok: false, status: 503, clone: () => { throw new Error('503 is not stored'); } });
        if (/extra/.test(url)) return sw.Sync.resolve(extra);
        if (/foreign/.test(url)) return sw.Sync.resolve(opaque);
        return sw.Sync.resolve(fresh);
    });
    const r = sw.get(sw.origin + '/app.html?fresh=2#top');
    assert.ok(r.intercepted);
    assert.equal(r.answer, fresh, 'online, the network answers even though a cached copy exists');
    assert.deepEqual(sw.fetched[0], [sw.origin + '/app.html?fresh=2#top', { cache: 'no-cache', credentials: 'same-origin' }], 'revalidated past the browser\'s HTTP cache');
    assert.deepEqual(sw.store['plainchant-prose-v15'][sw.origin + '/app.html'], { ok: true, body: 'new app (copy)' }, 'the stored copy is refreshed, keyed without the query');
    assert.equal(sw.store['plainchant-web-v1'][sw.origin + '/app.html'], 'web app', 'another app\'s cache is untouched');
    assert.equal(sw.get(sw.origin + '/missing.js').answer.status, 404, 'a 404 passes through');
    assert.equal(sw.store['plainchant-prose-v15'][sw.origin + '/missing.js'], undefined);
    sw.store['plainchant-prose-v15'][sw.origin + '/outage'] = 'cached outage fallback';
    assert.equal(sw.get(sw.origin + '/outage').answer, 'cached outage fallback', 'a 503 falls back to the cached copy when present');
    assert.equal(sw.get(sw.origin + '/extra.json').answer, extra, 'non-app URLs pass through');
    assert.equal(sw.store['plainchant-prose-v15'][sw.origin + '/extra.json'], undefined, 'non-app URLs are not stored in Prose cache');
    assert.equal(sw.get(sw.origin + '/foreign').answer, opaque, 'opaque or redirected foreign responses pass through');
    assert.equal(sw.store['plainchant-prose-v15'][sw.origin + '/foreign'], undefined, 'opaque responses are never stored in Prose cache');
    assert.equal(sw.get('https://fonts.example.org/a.woff2').intercepted, false, 'other origins are not handled');
    assert.equal(sw.get(sw.origin + '/app.html', 'POST').intercepted, false);
    const offline = runServiceWorker(() => offline.Sync.reject(new Error('offline')));
    assert.equal(offline.get(offline.origin + '/app.html?x=1').answer, 'cached app', 'offline, the stored copy answers');
    assert.equal(offline.install().settled, true);
    assert.equal(offline.added.length, (readRoot('sw.js').match(/^    '[^']+',?$/gm) || []).length, 'install stores every app file');
    assert.ok(offline.added.every((req) => req.cache === 'reload' && req.credentials === 'same-origin'), 'install skips HTTP cache with same-origin credentials');
});

test('offline: the dev server port is not Plainchant Web\'s 8080, so the two apps never share an origin', () => {
    const serve = JSON.parse(readRoot('package.json')).scripts.serve;
    assert.ok(/http\.server 8081$/.test(serve), serve);
});

test('structure: the features Prose does not use are gone: flex/grid handles, breakpoints, pseudo-state bar, Insert palette, Live JS, Console (P0-04)', () => {
    ['src/layout.js', 'src/app/stage-layout.js', 'src/app/layout-ui.js', 'src/app/css-media.js', 'src/app/css-states.js', 'src/app/insert-drag.js', 'src/app/console-ui.js', 'src/app/stage-live.js'].forEach((f) => assert.ok(!fs.existsSync(path.join(root, f)), f + ' should have been removed'));
    ['id="cssLayoutGroup"', 'id="cssMediaBar"', 'id="cssStateBar"', 'id="insertMenuBtn"', 'id="ctxInsertTrigger"', 'id="modeLiveBtn"', 'id="consoleList"'].forEach((needle) => assert.excludes(html, needle));
    const code = ['src/project.js', 'src/editing.js', 'src/css-ast.js'].map(readRoot).join('\n');
    ['buildLayoutBridgeScript', 'insertSnippet', 'setInsertMenuOpen', 'buildLiveBridgeScript', 'consoleBridge', 'forceStates', 'withState', 'MEDIA_PRESETS', 'dropPlacement', 'SNIPPETS', 'liveJs'].forEach((needle) => assert.excludes(code, needle));
});



test('structure: Scribe-only publication surfaces and native boundaries stay removed (P0-05)', () => {
    const removed = [
        'src/preview.js', 'src/book-stage.js', 'src/example-book.js', 'src/book-meta.js', 'src/book-cover.js',
        'src/book-contents.js', 'src/book-style.js', 'src/font-info.js', 'src/book-fonts.js', 'src/css-lint.js',
        'src/book-check.js', 'src/epubcheck-report.js', 'src/qr.js', 'src/book-a11y.js', 'src/book-roles.js',
        'src/book-pages.js', 'src/book-alt.js', 'src/book-order.js', 'src/book-matter.js', 'src/book-ncx.js',
        'src/book-images.js', 'src/book-layout.js', 'src/book-page.js', 'src/app/stage-book.js',
        'src/app/reader-ui.js', 'src/app/reader-device.js', 'src/app/stage-nav.js', 'src/app/book-ui.js',
        'src/app/spine-ui.js', 'src/app/contents-ui.js', 'src/app/cover-ui.js', 'src/app/fixed-layout-ui.js',
        'src/app/a11y-ui.js', 'src/app/structure-ui.js', 'src/app/matter-ui.js', 'src/app/style-ui.js',
        'src/app/fonts-ui.js', 'src/app/notes-ui.js', 'src/app/blocks-ui.js', 'src/app/epubcheck-ui.js',
        'src/app/preview-ui.js', 'src-tauri/src/epubcheck.rs', 'src-tauri/src/open_files.rs',
        'src-tauri/src/preview.rs', 'test/book-stage.test.js', 'test/book-meta.test.js',
        'test/book-contents.test.js', 'test/book-cover.test.js', 'test/book-style.test.js',
        'test/font-info.test.js', 'test/book-fonts.test.js', 'test/css-lint.test.js', 'test/book-check.test.js',
        'test/book-check-cases.js', 'test/epubcheck-report.test.js', 'test/preview.test.js', 'test/qr.test.js',
        'test/book-page.test.js', 'test/book-a11y.test.js', 'test/book-structure.test.js',
        'test/book-matter.test.js', 'test/book-ncx.test.js', 'test/book-images.test.js',
        'test/book-layout.test.js', 'test/images-oracle.test.js'
    ];
    removed.forEach((file) => assert.ok(!fs.existsSync(path.join(root, file)), file + ' returned'));
    assert.ok(!fs.existsSync(path.join(root, 'docs/manual.html')), 'the inherited Scribe manual returned');
    [
        'id="previewBtn"', 'id="deviceSwitch"', 'id="readerWrap"', 'data-insp="book"',
        'data-insp="chapters"', 'data-insp="layout"', 'id="cover-modal"', 'id="font-modal"',
        'id="preview-modal"', 'id="matter-modal"', 'id="alt-modal"', 'data-filter="epubcheck"'
    ].forEach((needle) => assert.excludes(html, needle));
    ['.reader-panel', '.contents-panel', '.stage-frame-wrap[data-device]', '.book-cover', '.font-list',
        '.a11y-set', '.preview-qr', '.matter-list'].forEach((needle) => assert.excludes(css, needle));
    const conf = JSON.parse(readRoot('src-tauri/tauri.conf.json'));
    assert.ok(!conf.bundle.fileAssociations, 'EPUB file association returned');
    assert.deepEqual(JSON.parse(readRoot('src-tauri/capabilities/default.json')).permissions,
        ['core:event:allow-listen', 'core:event:allow-unlisten']);
    const main = readRoot('src-tauri/src/main.rs');
    ['single_instance', 'save_cover_file', 'epubcheck::', 'preview::', 'open_files::'].forEach((needle) => assert.excludes(main, needle));
    assert.ok(listed.indexOf('book-binder-ui.js') > listed.indexOf('book-preview-ui.js'), 'book-binder-ui.js loads after book-preview-ui.js');
    assert.ok(listed.indexOf('book-corkboard-ui.js') > listed.indexOf('book-binder-ui.js'), 'book-corkboard-ui.js loads after book-binder-ui.js');
    const scripts = Array.from(html.matchAll(/<script src="([^"]+)"><\/script>/g)).map((m) => m[1]);
    assert.ok(scripts.indexOf('src/prose-xhtml.js') > scripts.indexOf('src/xml-ast.js') &&
        scripts.indexOf('src/prose-xhtml.js') < scripts.indexOf('src/epub-handoff.js'), 'prose-xhtml.js loads between xml-ast.js and epub-handoff.js');
    assert.ok(scripts.indexOf('src/epub-handoff.js') > scripts.indexOf('src/prose-xhtml.js') &&
        scripts.indexOf('src/epub-handoff.js') < scripts.indexOf('src/app/core.js'), 'epub-handoff.js loads before core.js');
    assert.ok(scripts.indexOf('src/docx-export.js') > scripts.indexOf('src/epub-handoff.js') &&
        scripts.indexOf('src/docx-export.js') < scripts.indexOf('src/app/core.js'), 'docx-export.js loads between epub-handoff.js and core.js');
    assert.ok(listed.indexOf('book-find-ui.js') > listed.indexOf('book-corkboard-ui.js'), 'book-find-ui.js loads after book-corkboard-ui.js');
    assert.ok(scripts.indexOf('src/stats.js') > scripts.indexOf('src/prose.js') &&
        scripts.indexOf('src/stats.js') < scripts.indexOf('src/app/core.js'), 'stats.js loads between prose.js and core.js');
    assert.ok(scripts.indexOf('src/narration.js') > scripts.indexOf('src/stats.js') &&
        scripts.indexOf('src/narration.js') < scripts.indexOf('src/app/core.js'), 'narration.js loads between stats.js and core.js');
    assert.ok(listed.indexOf('book-handoff-ui.js') > listed.indexOf('book-find-ui.js'), 'book-handoff-ui.js loads after book-find-ui.js');
    assert.ok(listed.indexOf('book-stats-ui.js') > listed.indexOf('book-handoff-ui.js'), 'book-stats-ui.js loads after book-handoff-ui.js');
    assert.ok(scripts.indexOf('src/book-versions.js') > scripts.indexOf('src/book-change.js') &&
        scripts.indexOf('src/book-versions.js') < scripts.indexOf('src/app/core.js'), 'book-versions.js loads between book-change.js and core.js');
    assert.ok(scripts.indexOf('src/markdown-export.js') > scripts.indexOf('src/book-versions.js') &&
        scripts.indexOf('src/markdown-export.js') < scripts.indexOf('src/app/core.js'), 'markdown-export.js loads between book-versions.js and core.js');
    assert.ok(listed.indexOf('book-versions-ui.js') > listed.indexOf('book-folder-ui.js'), 'book-versions-ui.js loads after book-folder-ui.js');
    assert.ok(listed.indexOf('book-export-ui.js') > listed.indexOf('book-versions-ui.js'), 'book-export-ui.js loads after book-versions-ui.js');
    ['id="bookBinder"', 'id="bookBinderList"', 'id="bookBinderUndoBtn"', 'id="bookBinderRedoBtn"', 'id="bookBinderStatus"',
        'id="bookCorkboardBtn"', 'id="bookCorkboard"', 'id="bookCorkboardGroups"', 'id="bookCorkboardUndoBtn"',
        'id="bookFindBtn"', 'id="bookFindPanel"', 'id="bookFindInput"', 'id="bookReplaceInput"', 'id="bookReplaceAllBtn"',
        'id="bookHandoffBtn"', 'id="book-handoff-modal"', 'id="bookHandoffExportBtn"', 'id="bookHandoffStatus"',
        'id="bookWordCounts"', 'id="bookCountSelection"', 'id="bookCountScene"', 'id="bookCountChapter"', 'id="bookCountBook"', 'id="bookCountNarration"',
        'id="bookTargetsBtn"', 'id="book-targets-modal"', 'id="bookTargetInput"', 'id="bookChapterTargetInput"', 'id="bookTargetsPortabilityNote"',
        'id="bookNarrationWpmInput"', 'id="bookNarrationBook"', 'id="setNarrationWpm"',
        'id="bookVersionsBtn"', 'id="book-versions-modal"', 'id="bookVersionForm"', 'id="bookVersionComparePane"', 'id="bookVersionRestorePane"', 'id="bookVersionRestoreConfirmBtn"',
        'id="bookExportBtn"', 'id="book-export-modal"', 'id="bookExportIncludeNotes"', 'id="bookExportIncludeSynopses"', 'id="bookExportIncludeBoneyards"', 'id="bookExportMarkdownBtn"', 'id="bookExportDocxBtn"'].forEach((needle) => assert.includes(html, needle));
});

test('accessibility: Books markup and CSS provide skip link, ARIA names, modal focus rings, and reduced-motion rules (P5-03)', () => {
    assert.includes(html, 'class="skip-link" href="#bookChapterSurfaces"');
    assert.includes(html, 'id="bookChapterSurfaces" tabindex="-1"');
    assert.ok(/id="bookFindCaseBtn"[^>]*aria-label="Match case"/.test(html), 'bookFindCaseBtn has explicit aria-label');
    assert.ok(/id="bookTargetMeter"[^>]*aria-label="Book target progress"/.test(html), 'bookTargetMeter has aria-label');
    assert.ok(/id="bookChapterTargetMeter"[^>]*aria-label="Chapter target progress"/.test(html), 'bookChapterTargetMeter has aria-label');

    const dialogs = Array.from(html.matchAll(/<div id="[^"]+" class="modal-overlay">([\s\S]*?)role="dialog"[^>]*aria-modal="true"[^>]*aria-labelledby="([^"]+)"/g));
    assert.ok(dialogs.length >= 10, 'every modal overlay declares role="dialog", aria-modal="true", and aria-labelledby');
    dialogs.forEach((m) => assert.includes(html, 'id="' + m[2] + '"', 'modal aria-labelledby target exists: ' + m[2]));

    assert.includes(css, '@media (prefers-reduced-motion: reduce)');
    assert.includes(css, '.modal-overlay :focus-visible');
    assert.includes(css, '.skip-link');
    assert.includes(readRoot('src/app/dialogs.js'), "document.getElementById('bookChapterEditor')");
    assert.includes(readRoot('src/app/book-versions-ui.js'), "compareBtn.setAttribute('aria-label'");
    assert.includes(readRoot('src/app/book-corkboard-ui.js'), "openBtn.setAttribute('aria-label'");
});

test('structure: the P0-06 harness targets the trimmed shell and exposes maintained browser and Rust commands', () => {
    const pkg = JSON.parse(readRoot('package.json'));
    assert.equal(pkg.scripts['test:browser'], 'node test/browser.js && node test/store-browser.js');
    assert.equal(pkg.scripts['tauri:test'], 'cargo test --manifest-path src-tauri/Cargo.toml');
    assert.ok(fs.existsSync(path.join(root, 'test', 'browser.js')), 'the maintained browser runner is missing');
    assert.ok(fs.existsSync(path.join(root, 'test', 'store-browser.js')), 'the IndexedDB browser runner is missing');
    const retainedTests = fs.readdirSync(path.join(root, 'test'))
        .filter((file) => file.endsWith('.js') && file !== 'structure.test.js')
        .map((file) => fs.readFileSync(path.join(root, 'test', file), 'utf8')).join('\n');
    [
        'BookMeta', 'BookA11y', 'BookRoles', 'BookPages', 'BookMatter', 'BookCover', 'BookFonts',
        'BookOrder', 'BookImages', 'BookLayout', 'BookNcx', 'BookCheck', 'EpubcheckReport', 'ExampleBook'
    ].forEach((name) => assert.excludes(retainedTests, name, name + ' returned to the retained test harness'));
});

test('structure: user help covers source format, backups, conflicts, restore, handoff, and late revisions (P5-06)', () => {
    const guide = readRoot('docs/USER_GUIDE.md');
    assert.ok(!guide.includes('\u2014'), 'USER_GUIDE.md contains an em dash');
    [
        'book.txt', 'research/', 'Save working copy ZIP', 'Set up sync', 'Review relink',
        'Write working copy to folder', 'Use folder copy', 'Accept current state',
        'Preview restore', 'Review recovery', 'Restore saved folder files',
        'Keep files and finish sync', 'Send to Scribe', 'Sent EPUB is stale'
    ].forEach((needle) => assert.includes(guide, needle, 'USER_GUIDE.md missing: ' + needle));

    const helpStart = html.indexOf('id="help-modal"');
    const helpEnd = html.indexOf('id="fileMenu"');
    const helpSection = html.slice(helpStart, helpEnd);
    [
        'Source format', 'Folder backups and working copies', 'Conflict choices',
        'Restore and interrupted writes', 'Handoff ownership and late revisions',
        'id="shortcutsHeading"', 'id="shortcutList"', 'id="helpLoadStarter"'
    ].forEach((needle) => assert.includes(helpSection, needle, 'help-modal missing: ' + needle));

    const home = readRoot('index.html');
    assert.includes(home, 'href="docs/USER_GUIDE.md"');
    assert.ok(!/in development/i.test(home), 'index.html still claims implemented features are in development');
    assert.includes(readRoot('docs/README.md'), 'USER_GUIDE.md');
    assert.includes(readRoot('README.md'), 'USER_GUIDE.md');
});
