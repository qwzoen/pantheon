mod os_widgets;

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem, Submenu},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, Manager, WindowEvent,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use tauri_plugin_window_state::StateFlags;

struct TrayMenuState {
    notif_sound_item: MenuItem<tauri::Wry>,
}

fn show_main_window(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

fn autostart_prefs_path(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    app.path()
        .app_data_dir()
        .ok()
        .map(|d| d.join("autostart_prefs.json"))
}

fn read_autostart_silent(app: &tauri::AppHandle) -> bool {
    let Some(path) = autostart_prefs_path(app) else {
        return true;
    };
    let Ok(raw) = std::fs::read_to_string(path) else {
        return true;
    };
    let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return true;
    };
    val.get("silent").and_then(|v| v.as_bool()).unwrap_or(true)
}

#[tauri::command]
fn get_autostart_silent(app: tauri::AppHandle) -> bool {
    read_autostart_silent(&app)
}

#[tauri::command]
fn set_autostart_silent(app: tauri::AppHandle, silent: bool) -> Result<(), String> {
    let path = autostart_prefs_path(&app).ok_or_else(|| "Veri klasörü bulunamadı".to_string())?;
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let body = serde_json::json!({ "silent": silent }).to_string();
    std::fs::write(&path, body).map_err(|e| format!("Autostart ayarı yazılamadı: {e}"))
}

#[tauri::command]
fn sync_tray_notif_sound(
    tray_state: tauri::State<'_, TrayMenuState>,
    enabled: bool,
) -> Result<(), String> {
    let label = if enabled {
        "Bildirim Sesi: Açık"
    } else {
        "Bildirim Sesi: Kapalı"
    };
    tray_state
        .notif_sound_item
        .set_text(label)
        .map_err(|e| format!("tepsi menüsü güncellenemedi: {e}"))
}

#[tauri::command]
async fn fetch_ota_json(url: String) -> Result<String, String> {
    let trimmed = url.trim();
    if !trimmed.starts_with("https://") {
        return Err("Sadece HTTPS OTA adresleri desteklenir".to_string());
    }
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .user_agent("Pantheon-Desktop/1.0")
        .build()
        .map_err(|e| format!("HTTP istemcisi kurulamadı: {e}"))?;
    let resp = client
        .get(trimmed)
        .header("Cache-Control", "no-cache")
        .send()
        .await
        .map_err(|e| format!("OTA manifest indirilemedi: {e}"))?;
    let status = resp.status();
    if !status.is_success() {
        return Err(format!("HTTP {status}"));
    }
    if let Some(len) = resp.content_length() {
        if len > 512 * 1024 {
            return Err("Manifest boyutu sınırı aşıyor".to_string());
        }
    }
    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("Yanıt okunamadı: {e}"))?;
    if bytes.len() > 512 * 1024 {
        return Err("Manifest boyutu sınırı aşıyor".to_string());
    }
    String::from_utf8(bytes.to_vec()).map_err(|e| format!("Geçersiz UTF-8: {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let toggle_shortcut = Shortcut::new(Some(Modifiers::ALT | Modifiers::SHIFT), Code::KeyP);

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }))
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    StateFlags::SIZE
                        | StateFlags::POSITION
                        | StateFlags::MAXIMIZED
                        | StateFlags::FULLSCREEN,
                )
                .with_filter(|label| label == "main")
                .build(),
        )
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if event.state() == ShortcutState::Pressed && shortcut == &toggle_shortcut {
                        if let Some(w) = app.get_webview_window("main") {
                            let visible = w.is_visible().unwrap_or(false);
                            let focused = w.is_focused().unwrap_or(false);
                            if visible && focused {
                                let _ = w.hide();
                            } else {
                                show_main_window(app);
                            }
                        }
                    }
                })
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            } else {
                os_widgets::handle_widget_window_event(window, event);
            }
        })
        .invoke_handler(tauri::generate_handler![
            os_widgets::sync_os_widget_snapshot,
            os_widgets::read_os_widget_snapshot,
            os_widgets::open_desktop_widget,
            os_widgets::close_desktop_widget,
            os_widgets::close_all_desktop_widgets,
            os_widgets::emit_os_widget_action,
            os_widgets::set_desktop_widget_pin,
            os_widgets::get_desktop_widget_states,
            sync_tray_notif_sound,
            fetch_ota_json,
            get_autostart_silent,
            set_autostart_silent
        ])
        .setup(move |app| {
            let _ = app.global_shortcut().register(toggle_shortcut);

            if let Some(w) = app.get_webview_window("main") {
                let _ = w.set_decorations(false);
                if std::env::args().any(|a| a == "--autostart") && read_autostart_silent(app.handle()) {
                    let _ = w.hide();
                }
            }

            let open_i = MenuItem::with_id(app, "open", "Pantheon'u Aç (Alt+Shift+P)", true, None::<&str>)?;
            let quick_note_i = MenuItem::with_id(app, "quick_note", "Hızlı Not Ekle", true, None::<&str>)?;
            let sep1 = PredefinedMenuItem::separator(app)?;

            let w_cal_i = MenuItem::with_id(app, "osw_calendar", "Takvim (Kompakt)", true, None::<&str>)?;
            let w_cal_lg_i = MenuItem::with_id(app, "osw_calendar_lg", "Takvim (Büyük · Notlu)", true, None::<&str>)?;
            let w_tb_i = MenuItem::with_id(app, "osw_timeblock", "Aktif 24 Saat Bloğu", true, None::<&str>)?;
            let w_cd_i = MenuItem::with_id(app, "osw_countdown", "Geri Sayım", true, None::<&str>)?;
            let w_hb_i = MenuItem::with_id(app, "osw_habits", "Alışkanlık Zinciri", true, None::<&str>)?;
            let w_st_i = MenuItem::with_id(app, "osw_sticky", "Yapışkan Not", true, None::<&str>)?;
            let w_qc_i = MenuItem::with_id(app, "osw_quickcapture", "Hızlı Yakalama", true, None::<&str>)?;
            let w_sep = PredefinedMenuItem::separator(app)?;
            let w_close_i = MenuItem::with_id(app, "osw_close_all", "Tüm Widget'ları Kapat", true, None::<&str>)?;
            let widgets_sub = Submenu::with_items(
                app,
                "Masaüstü Widget'ları",
                true,
                &[
                    &w_cal_i,
                    &w_cal_lg_i,
                    &w_tb_i,
                    &w_cd_i,
                    &w_hb_i,
                    &w_st_i,
                    &w_qc_i,
                    &w_sep,
                    &w_close_i,
                ],
            )?;

            let sep2 = PredefinedMenuItem::separator(app)?;
            let toggle_sound_i = MenuItem::with_id(
                app,
                "toggle_notif_sound",
                "Bildirim Sesi: Kapalı",
                true,
                None::<&str>,
            )?;
            let sep3 = PredefinedMenuItem::separator(app)?;
            let quit_i = MenuItem::with_id(app, "quit", "Çıkış", true, None::<&str>)?;

            let menu = Menu::with_items(
                app,
                &[
                    &open_i,
                    &quick_note_i,
                    &sep1,
                    &widgets_sub,
                    &sep2,
                    &toggle_sound_i,
                    &sep3,
                    &quit_i,
                ],
            )?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .show_menu_on_left_click(false)
                .tooltip("Pantheon (Alt+Shift+P)")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => show_main_window(app),
                    "quick_note" => {
                        show_main_window(app);
                        let _ = app.emit_to("main", "pantheon:tray-action", "quick-note");
                    }
                    "osw_calendar" => {
                        let _ = os_widgets::open_desktop_widget_default(app, "calendar");
                    }
                    "osw_calendar_lg" => {
                        let _ = os_widgets::open_desktop_widget_default(app, "calendar_lg");
                    }
                    "osw_timeblock" => {
                        let _ = os_widgets::open_desktop_widget_default(app, "timeblock");
                    }
                    "osw_countdown" => {
                        let _ = os_widgets::open_desktop_widget_default(app, "countdown");
                    }
                    "osw_habits" => {
                        let _ = os_widgets::open_desktop_widget_default(app, "habits");
                    }
                    "osw_sticky" => {
                        let _ = os_widgets::open_desktop_widget_default(app, "sticky");
                    }
                    "osw_quickcapture" => {
                        let _ = os_widgets::open_desktop_widget_default(app, "quickcapture");
                    }
                    "osw_close_all" => {
                        let _ = os_widgets::close_all_desktop_widgets(app.clone());
                    }
                    "toggle_notif_sound" => {
                        let _ = app.emit_to("main", "pantheon:tray-action", "toggle-notif-sound");
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            let _ = tray_builder.build(app)?;
            app.manage(TrayMenuState {
                notif_sound_item: toggle_sound_i,
            });
            os_widgets::restore_saved_widgets(app.handle());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Pantheon başlatılırken hata oluştu");
}
