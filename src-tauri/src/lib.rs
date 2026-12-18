use std::borrow::Cow;
use std::io::Cursor;
use std::path::Path;

use percent_encoding::percent_decode_str;
use tauri::ipc::{InvokeBody, Request};
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

#[cfg(debug_assertions)]
mod selftest;
mod updater;

const PNG_SIGNATURE: &[u8] = b"\x89PNG\r\n\x1a\n";

/// macOS WebKit can't encode WebP: `canvas.toBlob(..., 'image/webp')` silently
/// returns a PNG. When a `.webp` save arrives as PNG bytes, re-encode it here as
/// lossless WebP so the file matches its extension.
fn fix_format<'a>(filename: &str, bytes: &'a [u8]) -> Result<Cow<'a, [u8]>, String> {
    let wants_webp = filename.to_ascii_lowercase().ends_with(".webp");
    if !wants_webp || !bytes.starts_with(PNG_SIGNATURE) {
        return Ok(Cow::Borrowed(bytes));
    }
    let img = image::load_from_memory_with_format(bytes, image::ImageFormat::Png)
        .map_err(|e| format!("decoding PNG for WebP conversion: {e}"))?;
    let mut out = Cursor::new(Vec::new());
    img.write_to(&mut out, image::ImageFormat::WebP)
        .map_err(|e| format!("encoding WebP: {e}"))?;
    Ok(Cow::Owned(out.into_inner()))
}

/// Receives raw file bytes from the frontend (sent as a Uint8Array body, with the
/// suggested filename in the `x-filename` header), asks the user where to save
/// them, and writes the file. Returns `false` if the user cancelled.
#[tauri::command]
async fn save_file(app: AppHandle, request: Request<'_>) -> Result<bool, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected raw binary body".into());
    };

    let filename = request
        .headers()
        .get("x-filename")
        .and_then(|v| v.to_str().ok())
        .map(|v| percent_decode_str(v).decode_utf8_lossy().into_owned())
        .unwrap_or_else(|| "ditherscape-export".into());
    let bytes = fix_format(&filename, bytes)?;

    // Self-test mode (debug builds only): skip the dialog and save into the test dir.
    #[cfg(debug_assertions)]
    if let Some(dir) = selftest::output_dir() {
        let name = Path::new(&filename).file_name().ok_or("bad filename")?;
        let path = dir.join(name);
        std::fs::write(&path, &bytes).map_err(|e| format!("{}: {e}", path.display()))?;
        selftest::record_save(&name.to_string_lossy(), bytes.len());
        return Ok(true);
    }

    let mut dialog = app.dialog().file().set_file_name(&filename);
    if let Some(ext) = Path::new(&filename).extension().and_then(|e| e.to_str()) {
        dialog = dialog.add_filter(ext.to_uppercase(), &[ext]);
    }

    // Async commands run off the main thread, so the blocking dialog is safe here.
    let Some(path) = dialog.blocking_save_file() else {
        return Ok(false);
    };
    let path = path.into_path().map_err(|e| e.to_string())?;
    std::fs::write(&path, &bytes).map_err(|e| format!("{}: {e}", path.display()))?;
    Ok(true)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            updater::start(app.handle());
            Ok(())
        });

    #[cfg(debug_assertions)]
    let builder = builder
        .on_page_load(|webview, payload| selftest::on_page_load(webview, payload.event()))
        .invoke_handler(tauri::generate_handler![
            save_file,
            updater::pending_update,
            updater::install_update,
            selftest::selftest_input,
            selftest::selftest_saved,
            selftest::selftest_expect_update,
            selftest::selftest_log,
            selftest::selftest_done
        ]);

    #[cfg(not(debug_assertions))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        save_file,
        updater::pending_update,
        updater::install_update
    ]);

    builder
        .run(tauri::generate_context!())
        .expect("error while running DitherScape");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tiny_png() -> Vec<u8> {
        let img = image::RgbaImage::from_pixel(4, 3, image::Rgba([200, 40, 10, 255]));
        let mut out = Cursor::new(Vec::new());
        img.write_to(&mut out, image::ImageFormat::Png).unwrap();
        out.into_inner()
    }

    #[test]
    fn png_bytes_saved_as_webp_are_converted() {
        let png = tiny_png();
        let out = fix_format("x.webp", &png).unwrap();
        assert_eq!(&out[0..4], b"RIFF");
        assert_eq!(&out[8..12], b"WEBP");
        let back = image::load_from_memory(&out).unwrap();
        assert_eq!((back.width(), back.height()), (4, 3));
    }

    #[test]
    fn other_files_pass_through_untouched() {
        let png = tiny_png();
        assert!(matches!(fix_format("x.png", &png).unwrap(), Cow::Borrowed(_)));
        assert!(matches!(fix_format("x.webp", b"RIFF....WEBP").unwrap(), Cow::Borrowed(_)));
    }
}
