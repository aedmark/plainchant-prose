use std::fs;
use std::path::{Path, PathBuf};

fn copy_dir_recursive(src: &Path, dst: &Path) {
    fs::create_dir_all(dst).expect("failed to create staged asset directory");
    println!("cargo:rerun-if-changed={}", src.display());
    for entry in fs::read_dir(src).expect("failed to read asset directory").flatten() {
        let path = entry.path();
        let target = dst.join(entry.file_name());
        if path.is_dir() {
            copy_dir_recursive(&path, &target);
        } else {
            println!("cargo:rerun-if-changed={}", path.display());
            fs::copy(&path, &target).expect("failed to copy staged asset");
        }
    }
}

fn stage_frontend_dist() {
    let manifest_dir = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap());
    let root = manifest_dir.parent().unwrap();
    let dist = manifest_dir.join("dist");
    if dist.exists() {
        fs::remove_dir_all(&dist).expect("failed to clean stale frontend dist");
    }
    fs::create_dir_all(&dist).expect("failed to create frontend dist directory");

    for file in ["index.html", "app.html", "manifest.webmanifest", "sw.js"] {
        let src = root.join(file);
        println!("cargo:rerun-if-changed={}", src.display());
        if src.exists() {
            fs::copy(&src, dist.join(file)).expect("failed to copy staged root file");
        }
    }

    for dir in ["src", "fonts", "icons"] {
        let src = root.join(dir);
        if src.exists() {
            copy_dir_recursive(&src, &dist.join(dir));
        }
    }
}

fn main() {
    stage_frontend_dist();
    tauri_build::build()
}
