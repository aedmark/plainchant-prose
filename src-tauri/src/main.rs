#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod native_books;

use native_books::{decode_base64, FolderGrant, FolderScan, MoveReceipt, MutationReceipt,
    NativeBookState, NativeError, ReadEntry, RecoveryEntry};
use std::fs;
use std::io::Write;
use std::path::PathBuf;

#[tauri::command]
fn select_book_folder(book_id: String, state: tauri::State<NativeBookState>) -> Result<Option<FolderGrant>, NativeError> {
    let selected = rfd::FileDialog::new().set_title("Select the Plainchant Prose Book Folder").pick_folder();
    selected.map(|path| state.authorize_root(&book_id, path)).transpose()
}

#[tauri::command]
fn scan_book_folder(authority_id: String, state: tauri::State<NativeBookState>) -> Result<FolderScan, NativeError> {
    state.scan(&authority_id)
}

#[tauri::command]
fn read_book_entry(authority_id: String, path: String, expected_exact: Option<String>,
    state: tauri::State<NativeBookState>) -> Result<ReadEntry, NativeError> {
    state.read(&authority_id, &path, expected_exact.as_deref())
}

const MAX_ARCHIVE_BYTES: usize = 320 * 1024 * 1024;

fn validate_write_payload(kind: &str, text: Option<String>, data: Option<String>, path: &str) -> Result<Vec<u8>, NativeError> {
    match kind {
        "text" if data.is_none() => Ok(text.unwrap_or_default().into_bytes()),
        "binary" if text.is_none() => decode_base64(data.as_deref().unwrap_or(""))
            .ok_or_else(|| NativeError { code: "folder-binary-invalid".into(),
                message: "The research file data is not valid base64.".into(), path: Some(path.into()) }),
        _ => Err(NativeError { code: "folder-payload-invalid".into(),
            message: "The write payload kind does not match its data.".into(), path: Some(path.into()) }),
    }
}

fn validate_archive_payload(data: &str, label: &str) -> Result<Vec<u8>, String> {
    if data.len() > MAX_ARCHIVE_BYTES.div_ceil(3) * 4 {
        return Err(format!("The {label} exceeds 320 MiB."));
    }
    decode_base64(data)
        .filter(|bytes| bytes.len() <= MAX_ARCHIVE_BYTES && bytes.starts_with(b"PK\x03\x04"))
        .ok_or_else(|| format!("The {label} is invalid."))
}

#[tauri::command]
fn write_book_entry(authority_id: String, path: String, kind: String, text: Option<String>, data: Option<String>,
    expected_exact: Option<String>, state: tauri::State<NativeBookState>) -> Result<MutationReceipt, NativeError> {
    let bytes = validate_write_payload(&kind, text, data, &path)?;
    state.write(&authority_id, &path, &bytes, expected_exact.as_deref())
}

#[tauri::command]
fn delete_book_entry(authority_id: String, path: String, expected_exact: String,
    state: tauri::State<NativeBookState>) -> Result<MutationReceipt, NativeError> {
    state.delete(&authority_id, &path, &expected_exact)
}

#[tauri::command]
fn move_book_entry(authority_id: String, from_path: String, to_path: String, expected_source: String,
    expected_target: Option<String>, state: tauri::State<NativeBookState>) -> Result<MoveReceipt, NativeError> {
    state.move_entry(&authority_id, &from_path, &to_path, &expected_source, expected_target.as_deref())
}

#[tauri::command]
fn finalize_book_operations(authority_id: String, operation_ids: Vec<String>,
    state: tauri::State<NativeBookState>) -> Result<(), NativeError> {
    state.finalize(&authority_id, &operation_ids)
}

#[tauri::command]
fn rollback_book_operations(authority_id: String, operation_ids: Vec<String>,
    state: tauri::State<NativeBookState>) -> Result<(), NativeError> {
    state.rollback(&authority_id, &operation_ids)
}

#[tauri::command]
fn review_book_recovery(authority_id: String, state: tauri::State<NativeBookState>) -> Result<Vec<RecoveryEntry>, NativeError> {
    state.review_recovery(&authority_id)
}

#[tauri::command]
fn resolve_book_recovery(authority_id: String, entries: Vec<RecoveryEntry>, restore: bool,
    state: tauri::State<NativeBookState>) -> Result<(), NativeError> {
    state.resolve_recovery(&authority_id, &entries, restore)
}

#[tauri::command]
fn start_book_folder_watch(app: tauri::AppHandle, authority_id: String,
    state: tauri::State<NativeBookState>) -> Result<u64, NativeError> {
    state.start_watch(app, &authority_id)
}

#[tauri::command]
fn stop_book_folder_watch(authority_id: String, state: tauri::State<NativeBookState>) -> Result<(), NativeError> {
    state.stop_watch(&authority_id)
}

#[tauri::command]
fn release_book_folder(authority_id: String, book_id: String,
    state: tauri::State<NativeBookState>) -> Result<(), NativeError> {
    state.release(&authority_id, &book_id)
}

fn book_file_name(name: &str) -> String { plain_file_name(name, "epub", "book") }

fn plain_file_name(name: &str, ext: &str, fallback: &str) -> String {
    let base: String = name.rsplit(|character| character == '/' || character == '\\').next().unwrap_or("")
        .chars().filter(|character| !character.is_control() && !matches!(character, '<' | '>' | ':' | '"' | '|' | '?' | '*')).collect();
    let base = base.trim().trim_start_matches('.').to_string();
    let ending = format!(".{ext}");
    let stem = if base.to_ascii_lowercase().ends_with(&ending) { base[..base.len() - ending.len()].to_string() } else { base };
    format!("{}{}", if stem.trim().is_empty() { fallback } else { stem.trim() }, ending)
}

fn with_epub_extension(path: PathBuf) -> PathBuf {
    if path.extension().is_some_and(|extension| extension.eq_ignore_ascii_case("epub")) { return path; }
    let mut value = path.into_os_string();
    value.push(".epub");
    PathBuf::from(value)
}

// The EPUB handoff is unrelated to folder authority and retains its explicit Save dialog (D-005).
#[tauri::command]
fn save_book_file(name: String, data: String) -> Result<Option<String>, String> {
    let bytes = validate_archive_payload(&data, "EPUB book")?;
    let picked = rfd::FileDialog::new().set_title("Save the Book").set_file_name(book_file_name(&name))
        .add_filter("EPUB book", &["epub"]).save_file();
    let Some(chosen) = picked else { return Ok(None); };
    let path = with_epub_extension(chosen);
    fs::write(&path, bytes).map_err(|_| "The EPUB book could not be saved.".to_string())?;
    let file_name = path.file_name().map(|entry| entry.to_string_lossy().into_owned())
        .unwrap_or_else(|| book_file_name(&name));
    Ok(Some(file_name))
}

#[tauri::command]
fn save_working_copy_zip(name: String, data: String) -> Result<bool, String> {
    let bytes = validate_archive_payload(&data, "working copy ZIP")?;
    let Some(mut path) = rfd::FileDialog::new().set_title("Save a Working Copy ZIP")
        .set_file_name(plain_file_name(&name, "zip", "working-copy")).add_filter("Book ZIP", &["zip"]).save_file()
        else { return Ok(false); };
    if !path.extension().is_some_and(|extension| extension.eq_ignore_ascii_case("zip")) {
        let mut name = path.into_os_string();
        name.push(".zip");
        path = PathBuf::from(name);
    }
    let mut output = fs::OpenOptions::new().write(true).create_new(true).open(&path)
        .map_err(|_| "Choose a new filename for the working copy ZIP.".to_string())?;
    output.write_all(&bytes).and_then(|_| output.sync_all())
        .map_err(|_| "The working copy ZIP could not be saved completely.".to_string())?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use native_books::FileDescriptor;

    #[test]
    fn book_file_names_are_plain_and_end_in_epub() {
        assert_eq!(book_file_name("my-book.epub"), "my-book.epub");
        assert_eq!(book_file_name("../../etc/passwd"), "passwd.epub");
        assert_eq!(book_file_name("a\\b:c?.EPUB"), "bc.epub");
        assert_eq!(book_file_name(" .. "), "book.epub");
        assert_eq!(with_epub_extension(PathBuf::from("/tmp/My Book")), PathBuf::from("/tmp/My Book.epub"));
        assert_eq!(with_epub_extension(PathBuf::from("/tmp/a.EPUB")), PathBuf::from("/tmp/a.EPUB"));
    }

    #[test]
    fn command_payload_types_remain_serializable() {
        fn serializable<T: serde::Serialize>() {}
        serializable::<FolderGrant>();
        serializable::<FolderScan>();
        serializable::<ReadEntry>();
        serializable::<MutationReceipt>();
        serializable::<MoveReceipt>();
        serializable::<FileDescriptor>();
        serializable::<RecoveryEntry>();
    }

    #[test]
    fn tauri_context_enforces_strict_csp_disabled_global_tauri_and_linux_config() {
        let ctx: tauri::Context<tauri::Wry> = tauri::generate_context!();
        let cfg = ctx.config();
        assert!(!cfg.app.with_global_tauri);
        assert_eq!(cfg.product_name.as_deref(), Some("Plainchant Prose"));
        assert_eq!(cfg.identifier, "io.plainchant.prose");
        assert_eq!(cfg.version.as_deref(), Some("0.1.0"));
        assert_eq!(cfg.app.windows.len(), 1);
        assert_eq!(cfg.app.windows[0].label, "main");
        assert_eq!(cfg.app.windows[0].url, tauri::WebviewUrl::App("app.html".into()));
        assert!(!cfg.app.security.asset_protocol.enable);
        assert_eq!(cfg.app.security.dangerous_disable_asset_csp_modification,
            tauri::utils::config::DisabledCspModificationKind::default());
        assert!(cfg.bundle.active);
        assert!(cfg.bundle.file_associations.is_none());
        let csp = cfg.app.security.csp.as_ref().expect("CSP must be configured").to_string();
        for directive in [
            "default-src 'self'", "script-src 'self' 'nonce-plainchant-prose-stage'",
            "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self'",
            "connect-src 'self' ipc: http://ipc.localhost", "object-src 'none'", "base-uri 'self'",
            "form-action 'none'", "frame-src 'self' blob:", "frame-ancestors 'none'",
        ] {
            assert!(csp.contains(directive), "missing CSP directive {directive} in {csp}");
        }
        assert!(!csp.contains("unsafe-eval"));
        let script_src = csp.split(';').find(|part| part.trim().starts_with("script-src")).unwrap();
        assert!(!script_src.contains("unsafe-inline"));
    }

    #[test]
    fn runtime_authority_allows_only_local_main_event_listen_and_unlisten() {
        let mut ctx: tauri::Context<tauri::Wry> = tauri::generate_context!();
        let auth = ctx.runtime_authority_mut();
        assert!(auth.resolve_access("plugin:event|listen", "main", "main", &tauri::ipc::Origin::Local).is_some());
        assert!(auth.resolve_access("plugin:event|unlisten", "main", "main", &tauri::ipc::Origin::Local).is_some());
        for denied in [
            "plugin:event|emit", "plugin:event|emit_to", "plugin:window|create", "plugin:window|close",
            "plugin:window|set_title", "plugin:webview|create_webview", "plugin:webview|internal_toggle_devtools",
            "plugin:webview|print", "plugin:path|resolve", "plugin:app|version", "plugin:resources|close",
            "plugin:tray|new", "plugin:menu|new", "plugin:fs|read_file", "plugin:shell|execute",
            "plugin:opener|open_url", "plugin:dialog|open",
        ] {
            assert!(auth.resolve_access(denied, "main", "main", &tauri::ipc::Origin::Local).is_none(),
                "{denied} must not be allowed");
        }
        for window in ["other", "stage"] {
            assert!(auth.resolve_access("plugin:event|listen", window, window, &tauri::ipc::Origin::Local).is_none());
            assert!(auth.resolve_access("plugin:event|unlisten", window, window, &tauri::ipc::Origin::Local).is_none());
        }
        for raw in ["https://example.com", "http://127.0.0.1:8081"] {
            let remote = tauri::ipc::Origin::Remote { url: raw.parse().unwrap() };
            assert!(auth.resolve_access("plugin:event|listen", "main", "main", &remote).is_none());
            assert!(auth.resolve_access("plugin:event|unlisten", "main", "main", &remote).is_none());
        }
    }

    #[test]
    fn embedded_assets_include_prose_frontend_and_exclude_removed_scribe_files() {
        let ctx: tauri::Context<tauri::Wry> = tauri::generate_context!();
        let assets = ctx.assets();
        for expected in [
            "app.html", "index.html", "manifest.webmanifest", "sw.js",
            "src/prose.js", "src/app/tauri-book-folder.js",
        ] {
            assert!(assets.get(&tauri::utils::assets::AssetKey::from(expected)).is_some(),
                "missing embedded asset {expected}");
        }
        for removed in [
            "src/book-stage.js", "src/preview.js", "src/qr.js",
            "src/book-a11y.js", "src/example-book.js", "src/app/stage-book.js",
            "src/app/stage.js", "src/app/inspector-ui.js", "src/vendor/prism/prism.js",
            "src/code-shade.js",
        ] {
            assert!(assets.get(&tauri::utils::assets::AssetKey::from(removed)).is_none(),
                "stale Scribe asset leaked into dist: {removed}");
        }
    }

    #[test]
    fn native_command_payload_and_authority_allow_lists() {
        assert_eq!(validate_write_payload("text", Some("abc".into()), None, "a.md").unwrap(), b"abc");
        assert_eq!(validate_write_payload("binary", None, Some("aGVsbG8=".into()), "research/a.bin").unwrap(), b"hello");
        assert_eq!(validate_write_payload("text", Some("abc".into()), Some("YQ==".into()), "a.md").unwrap_err().code,
            "folder-payload-invalid");
        assert_eq!(validate_write_payload("other", Some("abc".into()), None, "a.md").unwrap_err().code,
            "folder-payload-invalid");
        assert_eq!(validate_write_payload("binary", None, Some("not-base64!".into()), "research/a.bin").unwrap_err().code,
            "folder-binary-invalid");

        assert_eq!(validate_archive_payload("UEsDBBQ=", "EPUB book").unwrap(), b"PK\x03\x04\x14");
        assert!(validate_archive_payload("aGVsbG8=", "EPUB book").is_err());
        assert!(validate_archive_payload("not-base64!", "EPUB book").is_err());
        assert!(validate_archive_payload(&"A".repeat(MAX_ARCHIVE_BYTES.div_ceil(3) * 4 + 4), "working copy ZIP").is_err());

        assert_eq!(plain_file_name("../../evil\nname?.zip", "zip", "working-copy"), "evilname.zip");
        assert_eq!(plain_file_name(" .. ", "zip", "working-copy"), "working-copy.zip");

        let state = NativeBookState::default();
        let bad = "ungranted-authority";
        assert_eq!(state.scan(bad).unwrap_err().code, "folder-authority-invalid");
        assert_eq!(state.read(bad, "book.txt", None).unwrap_err().code, "folder-authority-invalid");
        assert_eq!(state.write(bad, "book.txt", b"x", None).unwrap_err().code, "folder-authority-invalid");
        assert_eq!(state.delete(bad, "book.txt", "sha256:0").unwrap_err().code, "folder-authority-invalid");
        assert_eq!(state.move_entry(bad, "a.md", "b.md", "sha256:0", None).unwrap_err().code, "folder-authority-invalid");
        assert_eq!(state.finalize(bad, &[]).unwrap_err().code, "folder-authority-invalid");
        assert_eq!(state.rollback(bad, &[]).unwrap_err().code, "folder-authority-invalid");
        assert_eq!(state.review_recovery(bad).unwrap_err().code, "folder-authority-invalid");
        assert_eq!(state.resolve_recovery(bad, &[], false).unwrap_err().code, "folder-authority-invalid");
        assert_eq!(state.stop_watch(bad).unwrap_err().code, "folder-authority-invalid");
        assert_eq!(state.release(bad, "book-1").unwrap_err().code, "folder-authority-invalid");

        let temp = tempfile::tempdir().unwrap();
        assert_eq!(state.authorize_root("", temp.path().to_path_buf()).unwrap_err().code, "book-id-invalid");
        assert_eq!(state.authorize_root("bad\nid", temp.path().to_path_buf()).unwrap_err().code, "book-id-invalid");
        assert_eq!(state.authorize_root(&"x".repeat(201), temp.path().to_path_buf()).unwrap_err().code, "book-id-invalid");
    }
}

fn main() {
    tauri::Builder::default()
        .manage(NativeBookState::default())
        .invoke_handler(tauri::generate_handler![
            select_book_folder, scan_book_folder, read_book_entry, write_book_entry, delete_book_entry,
            move_book_entry, finalize_book_operations, rollback_book_operations, review_book_recovery,
            resolve_book_recovery, save_working_copy_zip, start_book_folder_watch,
            stop_book_folder_watch, release_book_folder, save_book_file
        ])
        .build(tauri::generate_context!())
        .expect("error while running Plainchant Prose Tauri application")
        .run(|_app, _event| {});
}
