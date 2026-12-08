use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

fn snapshot_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("app_data_dir alınamadı: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("klasör oluşturulamadı: {e}"))?;
    Ok(dir.join("os_widget_snapshot.json"))
}

fn sanitize_kind(kind: &str) -> String {
    let clean: String = kind
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .take(24)
        .collect();
    if clean.is_empty() {
        "today".to_string()
    } else {
        clean
    }
}

/// Ana Pantheon uygulamasından gelen canlı JSON özetini diske yazar ve açık masaüstü widget pencerelerine yayınlar.
#[tauri::command]
pub fn sync_os_widget_snapshot(app: AppHandle, payload_json: String) -> Result<(), String> {
    let path = snapshot_file_path(&app)?;
    fs::write(&path, payload_json.as_bytes())
        .map_err(|e| format!("snapshot yazılamadı: {e}"))?;
    let _ = app.emit("pantheon:widget-snapshot", payload_json);
    Ok(())
}

/// Yeni açılan bir masaüstü widget penceresinin ilk karede anında son veriyi okumasını sağlar.
#[tauri::command]
pub fn read_os_widget_snapshot(app: AppHandle) -> Result<String, String> {
    let path = snapshot_file_path(&app)?;
    if !path.exists() {
        return Ok("{}".to_string());
    }
    fs::read_to_string(&path).map_err(|e| format!("snapshot okunamadı: {e}"))
}

/// İleride eklenecek Windows masaüstü widget'ları için çerçevesiz, görev çubuğunda görünmeyen mini pencere açar.
#[tauri::command]
pub fn open_desktop_widget(
    app: AppHandle,
    kind: String,
    width: f64,
    height: f64,
) -> Result<(), String> {
    let safe_kind = sanitize_kind(&kind);
    let label = format!("osw-{safe_kind}");

    if let Some(existing) = app.get_webview_window(&label) {
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = existing.set_focus();
        return Ok(());
    }

    let w = width.clamp(180.0, 640.0);
    let h = height.clamp(110.0, 640.0);
    let url = WebviewUrl::App(format!("index.html?osWidget={safe_kind}").into());

    WebviewWindowBuilder::new(&app, &label, url)
        .title(format!("Pantheon Widget · {safe_kind}"))
        .inner_size(w, h)
        .min_inner_size(160.0, 100.0)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .skip_taskbar(true)
        .resizable(true)
        .build()
        .map_err(|e| format!("masaüstü widget penceresi açılamadı: {e}"))?;

    Ok(())
}

/// Açık bir Windows masaüstü widget penceresini kapatır.
#[tauri::command]
pub fn close_desktop_widget(app: AppHandle, kind: String) -> Result<(), String> {
    let safe_kind = sanitize_kind(&kind);
    let label = format!("osw-{safe_kind}");
    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.close();
    }
    Ok(())
}

/// Masaüstü widget penceresinden (ör. Büyük Takvim not ekleme/tikleme) ana Pantheon penceresine eylem iletir.
#[tauri::command]
pub fn emit_os_widget_action(app: AppHandle, action_json: String) -> Result<(), String> {
    let _ = app.emit("pantheon:widget-action", action_json);
    Ok(())
}
