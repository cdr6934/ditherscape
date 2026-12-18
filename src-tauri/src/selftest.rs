//! Debug-only end-to-end self-test of import and export inside the real webview.
//!
//! Compiled only into debug builds and activated only when
//! `DITHERSCAPE_SELFTEST_DIR` is set. In that mode:
//! - `save_file` writes into that directory instead of showing the Save dialog,
//! - `selftest.js` is injected after the page loads; it imports the file named by
//!   `DITHERSCAPE_SELFTEST_INPUT` through the app's own file input and then drives
//!   every export format through the Export button,
//! - results are printed to stdout and the app exits (code 0 = all passed).
//!
//! Run with `npm run test:app`.

use std::path::PathBuf;
use std::sync::Mutex;

use tauri::ipc::Response;
use tauri::webview::PageLoadEvent;
use tauri::{AppHandle, Webview};

/// (filename, byte length) of every file saved during the self-test.
static SAVED: Mutex<Vec<(String, usize)>> = Mutex::new(Vec::new());

pub fn record_save(name: &str, len: usize) {
    SAVED.lock().unwrap().push((name.to_string(), len));
}

#[tauri::command]
pub fn selftest_saved() -> Vec<(String, usize)> {
    SAVED.lock().unwrap().clone()
}

pub const SCRIPT: &str = include_str!("../selftest.js");

pub fn output_dir() -> Option<PathBuf> {
    std::env::var_os("DITHERSCAPE_SELFTEST_DIR").map(PathBuf::from)
}

pub fn on_page_load(webview: &Webview, event: PageLoadEvent) {
    if event == PageLoadEvent::Finished && output_dir().is_some() {
        if let Err(e) = webview.eval(SCRIPT) {
            eprintln!("[selftest] failed to inject script: {e}");
        }
    }
}

#[tauri::command]
pub fn selftest_input() -> Result<Response, String> {
    let path = std::env::var("DITHERSCAPE_SELFTEST_INPUT")
        .map_err(|_| "DITHERSCAPE_SELFTEST_INPUT not set".to_string())?;
    let bytes = std::fs::read(&path).map_err(|e| format!("{path}: {e}"))?;
    Ok(Response::new(bytes))
}

/// Expected update version for the updater check ("none" = expect no banner).
#[tauri::command]
pub fn selftest_expect_update() -> Option<String> {
    std::env::var("DITHERSCAPE_SELFTEST_EXPECT_UPDATE").ok()
}

#[tauri::command]
pub fn selftest_log(message: String) {
    println!("[selftest] {message}");
}

#[tauri::command]
pub fn selftest_done(app: AppHandle, failures: u32) {
    println!("[selftest] finished with {failures} failure(s)");
    app.exit(if failures == 0 { 0 } else { 1 });
}
