use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopWidgetLayout {
    pub x: Option<i32>,
    pub y: Option<i32>,
    pub width: f64,
    pub height: f64,
    pub always_on_top: bool,
    pub open: bool,
}

pub fn default_preset_size(kind: &str) -> (f64, f64) {
    match kind {
        "countdown" => (224.0, 122.0),
        "sticky" => (242.0, 210.0),
        "habits" => (234.0, 128.0),
        "timeblock" => (256.0, 196.0),
        "calendar" => (192.0, 172.0),
        "calendar_lg" => (468.0, 252.0),
        "quickcapture" => (244.0, 66.0),
        _ => (240.0, 150.0),
    }
}

fn snapshot_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("app_data_dir alınamadı: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("klasör oluşturulamadı: {e}"))?;
    Ok(dir.join("os_widget_snapshot.json"))
}

fn layouts_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("app_data_dir alınamadı: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("klasör oluşturulamadı: {e}"))?;
    Ok(dir.join("os_widget_windows.json"))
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

fn read_layouts_map(app: &AppHandle) -> HashMap<String, DesktopWidgetLayout> {
    let Ok(path) = layouts_file_path(app) else {
        return HashMap::new();
    };
    if !path.exists() {
        return HashMap::new();
    }
    let Ok(raw) = fs::read_to_string(&path) else {
        return HashMap::new();
    };
    serde_json::from_str::<HashMap<String, DesktopWidgetLayout>>(&raw).unwrap_or_default()
}

fn write_layouts_map(app: &AppHandle, map: &HashMap<String, DesktopWidgetLayout>) {
    if let Ok(path) = layouts_file_path(app) {
        if let Ok(json) = serde_json::to_string_pretty(map) {
            let _ = fs::write(&path, json.as_bytes());
        }
    }
}

fn is_position_on_any_monitor(app: &AppHandle, x: i32, y: i32, w: f64, h: f64) -> bool {
    if x <= -30000 || y <= -30000 {
        return false;
    }
    match app.available_monitors() {
        Ok(monitors) if !monitors.is_empty() => {
            let wx = x as f64;
            let wy = y as f64;
            let ww = w.max(120.0);
            let wh = h.max(60.0);
            for m in monitors {
                let sf = m.scale_factor().max(0.5);
                let mp = m.position();
                let ms = m.size();
                let mx = (mp.x as f64) / sf;
                let my = (mp.y as f64) / sf;
                let mw = (ms.width as f64) / sf;
                let mh = (ms.height as f64) / sf;
                let overlap_x = (wx + ww).min(mx + mw) - wx.max(mx);
                let overlap_y = (wy + wh).min(my + mh) - wy.max(my);
                if overlap_x >= 60.0_f64.min(ww) && overlap_y >= 36.0_f64.min(wh) && wy >= my - 20.0 {
                    return true;
                }
            }
            false
        }
        _ => x >= -4000 && x <= 8000 && y >= -4000 && y <= 8000,
    }
}

fn capture_window_geometry(window: &WebviewWindow, layout: &mut DesktopWidgetLayout) {
    let scale = window.scale_factor().unwrap_or(1.0).max(0.5);
    if let Ok(pos) = window.outer_position() {
        let lx = ((pos.x as f64) / scale).round() as i32;
        let ly = ((pos.y as f64) / scale).round() as i32;
        if lx > -30000 && ly > -30000 {
            layout.x = Some(lx);
            layout.y = Some(ly);
        }
    }
    if let Ok(sz) = window.inner_size() {
        let lw = (sz.width as f64) / scale;
        let lh = (sz.height as f64) / scale;
        if lw >= 160.0 && lh >= 60.0 {
            layout.width = lw.clamp(160.0, 720.0);
            layout.height = lh.clamp(62.0, 720.0);
        }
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

/// Windows masaüstü widget'ı açar; kayıtlı konum/boyut/sabitleme ayarını geri yükler.
#[tauri::command]
pub fn open_desktop_widget(
    app: AppHandle,
    kind: String,
    width: f64,
    height: f64,
) -> Result<(), String> {
    let safe_kind = sanitize_kind(&kind);
    let label = format!("osw-{safe_kind}");
    let (def_w, def_h) = default_preset_size(&safe_kind);

    let mut map = read_layouts_map(&app);
    let saved = map.get(&safe_kind).cloned();

    let w = match &saved {
        Some(l) if l.width >= 160.0 => l.width.clamp(160.0, 720.0),
        _ => (if width >= 160.0 { width } else { def_w }).clamp(180.0, 720.0),
    };
    let h = match &saved {
        Some(l) if l.height >= 60.0 => l.height.clamp(62.0, 720.0),
        _ => (if height >= 60.0 { height } else { def_h }).clamp(62.0, 720.0),
    };
    let always_on_top = saved.as_ref().map(|l| l.always_on_top).unwrap_or(false);

    if let Some(existing) = app.get_webview_window(&label) {
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = existing.set_always_on_top(always_on_top);
        let _ = existing.set_focus();
        let entry = map.entry(safe_kind).or_insert(DesktopWidgetLayout {
            x: None,
            y: None,
            width: w,
            height: h,
            always_on_top,
            open: true,
        });
        entry.open = true;
        write_layouts_map(&app, &map);
        return Ok(());
    }

    let url = WebviewUrl::App("index.html".into());
    let init_js = format!(
        "window.__PANTHEON_OS_WIDGET__ = {:?}; window.__PANTHEON_OS_WIDGET_PINNED__ = {};",
        safe_kind, always_on_top
    );

    let mut builder = WebviewWindowBuilder::new(&app, &label, url)
        .title(format!("Pantheon Widget · {safe_kind}"))
        .inner_size(w, h)
        .min_inner_size(160.0, 62.0)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .skip_taskbar(true)
        .resizable(true)
        .always_on_top(always_on_top)
        .initialization_script(&init_js);

    if let Some(ref l) = saved {
        if let (Some(sx), Some(sy)) = (l.x, l.y) {
            if is_position_on_any_monitor(&app, sx, sy, w, h) {
                builder = builder.position(sx as f64, sy as f64);
            }
        }
    }

    builder
        .build()
        .map_err(|e| format!("masaüstü widget penceresi açılamadı: {e}"))?;

    let entry = map.entry(safe_kind).or_insert(DesktopWidgetLayout {
        x: saved.as_ref().and_then(|l| l.x),
        y: saved.as_ref().and_then(|l| l.y),
        width: w,
        height: h,
        always_on_top,
        open: true,
    });
    entry.width = w;
    entry.height = h;
    entry.always_on_top = always_on_top;
    entry.open = true;
    write_layouts_map(&app, &map);

    Ok(())
}

pub fn open_desktop_widget_default(app: &AppHandle, kind: &str) -> Result<(), String> {
    let safe_kind = sanitize_kind(kind);
    let (w, h) = default_preset_size(&safe_kind);
    open_desktop_widget(app.clone(), safe_kind, w, h)
}

/// Açık bir Windows masaüstü widget penceresini kapatır (konumu koruyup `open = false` işaretler).
#[tauri::command]
pub fn close_desktop_widget(app: AppHandle, kind: String) -> Result<(), String> {
    let safe_kind = sanitize_kind(&kind);
    let label = format!("osw-{safe_kind}");
    let mut map = read_layouts_map(&app);
    let (def_w, def_h) = default_preset_size(&safe_kind);
    let entry = map.entry(safe_kind).or_insert(DesktopWidgetLayout {
        x: None,
        y: None,
        width: def_w,
        height: def_h,
        always_on_top: false,
        open: false,
    });
    if let Some(win) = app.get_webview_window(&label) {
        capture_window_geometry(&win, entry);
        let _ = win.close();
    }
    entry.open = false;
    write_layouts_map(&app, &map);
    Ok(())
}

/// Açık tüm Windows masaüstü widget pencerelerini (osw-*) kapatır.
#[tauri::command]
pub fn close_all_desktop_widgets(app: AppHandle) -> Result<usize, String> {
    let mut closed = 0usize;
    let mut map = read_layouts_map(&app);
    for (label, win) in app.webview_windows() {
        if let Some(rest) = label.strip_prefix("osw-") {
            let safe_kind = sanitize_kind(rest);
            let (def_w, def_h) = default_preset_size(&safe_kind);
            let entry = map.entry(safe_kind).or_insert(DesktopWidgetLayout {
                x: None,
                y: None,
                width: def_w,
                height: def_h,
                always_on_top: false,
                open: false,
            });
            capture_window_geometry(&win, entry);
            entry.open = false;
            let _ = win.close();
            closed += 1;
        }
    }
    for entry in map.values_mut() {
        entry.open = false;
    }
    write_layouts_map(&app, &map);
    Ok(closed)
}

/// Masaüstü widget penceresinin Her Zaman Üstte (sabitleme) durumunu günceller ve kaydeder.
#[tauri::command]
pub fn set_desktop_widget_pin(
    app: AppHandle,
    kind: String,
    always_on_top: bool,
) -> Result<bool, String> {
    let safe_kind = sanitize_kind(&kind);
    let label = format!("osw-{safe_kind}");
    let (def_w, def_h) = default_preset_size(&safe_kind);
    let mut map = read_layouts_map(&app);
    let entry = map.entry(safe_kind.clone()).or_insert(DesktopWidgetLayout {
        x: None,
        y: None,
        width: def_w,
        height: def_h,
        always_on_top,
        open: app.get_webview_window(&label).is_some(),
    });
    entry.always_on_top = always_on_top;
    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.set_always_on_top(always_on_top);
    }
    write_layouts_map(&app, &map);
    let payload = serde_json::json!({
        "kind": safe_kind,
        "alwaysOnTop": always_on_top
    })
    .to_string();
    let _ = app.emit("pantheon:widget-pin-changed", payload);
    Ok(always_on_top)
}

/// Kayıtlı ve açık masaüstü widget durumlarını JSON olarak döndürür.
#[tauri::command]
pub fn get_desktop_widget_states(app: AppHandle) -> Result<String, String> {
    let mut map = read_layouts_map(&app);
    for (k, entry) in map.iter_mut() {
        let label = format!("osw-{k}");
        entry.open = app.get_webview_window(&label).is_some();
    }
    serde_json::to_string(&map).map_err(|e| format!("widget durumları serileştirilemedi: {e}"))
}

#[derive(Default)]
struct PendingWidgetGeo {
    x: Option<i32>,
    y: Option<i32>,
    width: Option<f64>,
    height: Option<f64>,
}

static WIDGET_FLUSH_TIMES: OnceLock<Mutex<HashMap<String, Instant>>> = OnceLock::new();
static WIDGET_PENDING_GEO: OnceLock<Mutex<HashMap<String, PendingWidgetGeo>>> = OnceLock::new();

/// Pencere hareket/boyut/kapatma olaylarında masaüstü widget durumunu hız sınırlamalı diske kaydeder.
pub fn handle_widget_window_event(window: &tauri::Window, event: &WindowEvent) {
    let label = window.label();
    let Some(rest) = label.strip_prefix("osw-") else {
        return;
    };
    let safe_kind = sanitize_kind(rest);
    let app = window.app_handle();
    let scale = window.scale_factor().unwrap_or(1.0).max(0.5);

    let pending_lock = WIDGET_PENDING_GEO.get_or_init(|| Mutex::new(HashMap::new()));
    let flush_lock = WIDGET_FLUSH_TIMES.get_or_init(|| Mutex::new(HashMap::new()));

    let should_flush_throttled = |kind: &str| -> bool {
        if let Ok(mut times) = flush_lock.lock() {
            let now = Instant::now();
            if let Some(prev) = times.get(kind) {
                if now.duration_since(*prev) < Duration::from_millis(350) {
                    return false;
                }
            }
            times.insert(kind.to_string(), now);
            true
        } else {
            false
        }
    };

    let flush_kind = |kind: &str, force_open: Option<bool>| {
        let (def_w, def_h) = default_preset_size(kind);
        let mut map = read_layouts_map(app);
        let entry = map.entry(kind.to_string()).or_insert(DesktopWidgetLayout {
            x: None,
            y: None,
            width: def_w,
            height: def_h,
            always_on_top: false,
            open: force_open.unwrap_or(true),
        });
        if let Ok(mut pending_map) = pending_lock.lock() {
            if let Some(pg) = pending_map.remove(kind) {
                if let (Some(px), Some(py)) = (pg.x, pg.y) {
                    entry.x = Some(px);
                    entry.y = Some(py);
                }
                if let (Some(pw), Some(ph)) = (pg.width, pg.height) {
                    entry.width = pw;
                    entry.height = ph;
                }
            }
        }
        if let Some(op) = force_open {
            entry.open = op;
        }
        write_layouts_map(app, &map);
    };

    match event {
        WindowEvent::Moved(pos) => {
            let lx = ((pos.x as f64) / scale).round() as i32;
            let ly = ((pos.y as f64) / scale).round() as i32;
            if lx <= -30000 || ly <= -30000 {
                return;
            }
            if let Ok(mut pending_map) = pending_lock.lock() {
                let pg = pending_map.entry(safe_kind.clone()).or_default();
                pg.x = Some(lx);
                pg.y = Some(ly);
            }
            if should_flush_throttled(&safe_kind) {
                flush_kind(&safe_kind, None);
            }
        }
        WindowEvent::Resized(sz) => {
            let lw = (sz.width as f64) / scale;
            let lh = (sz.height as f64) / scale;
            if lw < 160.0 || lh < 60.0 {
                return;
            }
            if let Ok(mut pending_map) = pending_lock.lock() {
                let pg = pending_map.entry(safe_kind.clone()).or_default();
                pg.width = Some(lw.clamp(160.0, 720.0));
                pg.height = Some(lh.clamp(62.0, 720.0));
            }
            if should_flush_throttled(&safe_kind) {
                flush_kind(&safe_kind, None);
            }
        }
        WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed => {
            flush_kind(&safe_kind, Some(false));
        }
        _ => {}
    }
}

/// Önceki oturumda açık bırakılmış masaüstü widget'ları kayıtlı konumlarıyla otomatik açar.
pub fn restore_saved_widgets(app: &AppHandle) {
    let map = read_layouts_map(app);
    let mut to_open: Vec<String> = map
        .into_iter()
        .filter_map(|(k, l)| if l.open { Some(k) } else { None })
        .collect();
    to_open.sort();
    for kind in to_open {
        let _ = open_desktop_widget_default(app, &kind);
    }
}

/// Masaüstü widget penceresinden (ör. Büyük Takvim not ekleme/tikleme) ana Pantheon penceresine eylem iletir.
#[tauri::command]
pub fn emit_os_widget_action(app: AppHandle, action_json: String) -> Result<(), String> {
    let _ = app.emit("pantheon:widget-action", action_json);
    Ok(())
}
