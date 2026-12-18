//! Automatic updates.
//!
//! On launch (and every few hours after that) the app asks the release endpoint in
//! `tauri.conf.json` for `latest.json`. If a newer, correctly signed version exists,
//! it downloads it in the background and tells the window ("update-ready"), which
//! shows a "Restart to update" banner. Installing only happens when the user clicks
//! it, so nobody loses work to a surprise restart.
//!
//! Release builds always check. Debug builds only check when
//! `DITHERSCAPE_UPDATE_ENDPOINT` is set (used to test the flow against a local
//! server); that variable is ignored in release builds.

use std::sync::Mutex;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Runtime, State};
use tauri_plugin_updater::{Update, UpdaterExt};

const RECHECK_EVERY: Duration = Duration::from_secs(6 * 60 * 60);

#[derive(Default)]
pub struct PendingUpdate(Mutex<Option<(Update, Vec<u8>)>>);

#[derive(Clone, Serialize)]
pub struct UpdateInfo {
    version: String,
    current_version: String,
    notes: Option<String>,
}

impl UpdateInfo {
    fn from(update: &Update) -> Self {
        Self {
            version: update.version.clone(),
            current_version: update.current_version.clone(),
            notes: update.body.clone(),
        }
    }
}

fn endpoint_override() -> Option<String> {
    if cfg!(debug_assertions) {
        std::env::var("DITHERSCAPE_UPDATE_ENDPOINT").ok()
    } else {
        None
    }
}

pub fn start<R: Runtime>(app: &AppHandle<R>) {
    app.manage(PendingUpdate::default());
    if cfg!(debug_assertions) && endpoint_override().is_none() {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        loop {
            if let Err(e) = check_and_download(&app).await {
                eprintln!("[updater] check failed: {e}");
            }
            tokio::time::sleep(RECHECK_EVERY).await;
        }
    });
}

async fn check_and_download<R: Runtime>(app: &AppHandle<R>) -> Result<(), String> {
    let mut builder = app.updater_builder();
    if let Some(url) = endpoint_override() {
        let url = url.parse().map_err(|e| format!("bad endpoint: {e}"))?;
        builder = builder.endpoints(vec![url]).map_err(|e| e.to_string())?;
    }
    let updater = builder.build().map_err(|e| e.to_string())?;
    let Some(update) = updater.check().await.map_err(|e| e.to_string())? else {
        println!("[updater] up to date");
        return Ok(());
    };

    let state = app.state::<PendingUpdate>();
    let already = state
        .0
        .lock()
        .unwrap()
        .as_ref()
        .is_some_and(|(u, _)| u.version == update.version);
    if already {
        return Ok(());
    }

    println!("[updater] downloading {}", update.version);
    // download() verifies the signature against the pubkey in tauri.conf.json.
    let bytes = update
        .download(|_, _| {}, || {})
        .await
        .map_err(|e| e.to_string())?;
    let info = UpdateInfo::from(&update);
    *state.0.lock().unwrap() = Some((update, bytes));
    println!("[updater] ready: {}", info.version);
    app.emit("update-ready", info).map_err(|e| e.to_string())
}

/// Lets the page ask on load, in case the update finished before it was listening.
#[tauri::command]
pub fn pending_update(state: State<'_, PendingUpdate>) -> Option<UpdateInfo> {
    state.0.lock().unwrap().as_ref().map(|(u, _)| UpdateInfo::from(u))
}

/// Installs the downloaded update and restarts into the new version.
#[tauri::command]
pub fn install_update(app: AppHandle, state: State<'_, PendingUpdate>) -> Result<(), String> {
    let Some((update, bytes)) = state.0.lock().unwrap().take() else {
        return Err("no update has been downloaded".into());
    };
    update.install(&bytes).map_err(|e| e.to_string())?;
    app.restart();
}
